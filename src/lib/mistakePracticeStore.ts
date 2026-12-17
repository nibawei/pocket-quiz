import type {
  PracticeAnswer,
  PracticeAttempt,
  PracticeRetry,
  PracticeSession,
  PracticeSourceState
} from "../types";
import { isCorrect } from "./quiz";
import {
  applyPracticeAwards,
  defaultSourceState,
  isAutomaticallyGraded,
  resetSourceState
} from "./mistakePractice";

const DB_NAME = "pocketQuizPractice";
const DB_VERSION = 1;
export const PRACTICE_CHANGED_EVENT = "pocket-quiz-practice-changed";

type StoreName = "sources" | "attempts" | "awards" | "sessions";

interface PracticeAwardRecord {
  id: string;
  itemId: string;
  sessionId: string;
  sourceId: string;
  points: number;
  scoreAfter: number;
  mastered: boolean;
  createdAt: number;
}

export interface PracticeStoreSnapshot {
  sources: PracticeSourceState[];
  sessions: PracticeSession[];
  attempts: PracticeAttempt[];
  awards: PracticeAwardRecord[];
}

export interface SourceSeed {
  sourceId: string;
  questionId: string;
  mastered: boolean;
}

let databasePromise: Promise<IDBDatabase> | null = null;

function database(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise;
  databasePromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("当前环境不支持本地事务数据库"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("sources")) {
        db.createObjectStore("sources", { keyPath: "sourceId" });
      }
      if (!db.objectStoreNames.contains("attempts")) {
        db.createObjectStore("attempts", { keyPath: "itemId" });
      }
      if (!db.objectStoreNames.contains("awards")) {
        db.createObjectStore("awards", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("sessions")) {
        db.createObjectStore("sessions", { keyPath: "id" });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        databasePromise = null;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error || new Error("无法打开错题练习数据库"));
    request.onblocked = () => reject(new Error("错题练习数据库被其他页面占用"));
  });
  return databasePromise;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("本地数据库操作失败"));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("本地数据库事务失败"));
    transaction.onabort = () => reject(transaction.error || new Error("本地数据库事务已取消"));
  });
}

async function openTransaction<T>(
  stores: StoreName[],
  mode: IDBTransactionMode,
  action: (transaction: IDBTransaction) => Promise<T>
): Promise<T> {
  const db = await database();
  const transaction = db.transaction(stores, mode);
  const done = transactionDone(transaction);
  try {
    const result = await action(transaction);
    await done;
    return result;
  } catch (error) {
    try {
      transaction.abort();
    } catch {
      // The transaction may already have aborted because of a request error.
    }
    try {
      await done;
    } catch {
      // Preserve the original action error.
    }
    throw error;
  }
}

function notifyPracticeChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(PRACTICE_CHANGED_EVENT));
  }
}

function initializeMissingSources(
  transaction: IDBTransaction,
  seeds: SourceSeed[]
): Promise<PracticeSourceState[]> {
  const store = transaction.objectStore("sources");
  return Promise.all(
    seeds.map(async (seed) => {
      const current = (await requestResult(store.get(seed.sourceId))) as PracticeSourceState | undefined;
      if (current) return current;
      const created = defaultSourceState(seed.sourceId, seed.questionId, seed.mastered);
      await requestResult(store.put(created));
      return created;
    })
  );
}

export async function initializePracticeSources(seeds: SourceSeed[]): Promise<PracticeSourceState[]> {
  if (!seeds.length) return [];
  const states = await openTransaction(["sources"], "readwrite", (transaction) =>
    initializeMissingSources(transaction, seeds)
  );
  notifyPracticeChanged();
  return states;
}

export async function loadPracticeSnapshot(): Promise<PracticeStoreSnapshot> {
  return openTransaction(["sources", "sessions", "attempts", "awards"], "readonly", async (transaction) => {
    const [sources, sessions, attempts, awards] = await Promise.all([
      requestResult(transaction.objectStore("sources").getAll()) as Promise<PracticeSourceState[]>,
      requestResult(transaction.objectStore("sessions").getAll()) as Promise<PracticeSession[]>,
      requestResult(transaction.objectStore("attempts").getAll()) as Promise<PracticeAttempt[]>,
      requestResult(transaction.objectStore("awards").getAll()) as Promise<PracticeAwardRecord[]>
    ]);
    return { sources, sessions, attempts, awards };
  });
}

export async function startPracticeSession(
  session: PracticeSession,
  seeds: SourceSeed[]
): Promise<PracticeSession> {
  const saved = await openTransaction(
    ["sources", "sessions"],
    "readwrite",
    async (transaction) => {
      await initializeMissingSources(transaction, seeds);
      const sourceStore = transaction.objectStore("sources");
      const normalizedItems = await Promise.all(
        session.items.map(async (item) => {
          const allocations = await Promise.all(
            item.allocations.map(async (allocation) => {
              const state = (await requestResult(sourceStore.get(allocation.sourceId))) as
                | PracticeSourceState
                | undefined;
              return {
                ...allocation,
                cycle: state?.cycle ?? allocation.cycle,
                points: state?.mastered ? 0 : allocation.points
              };
            })
          );
          return { ...item, allocations };
        })
      );
      const next: PracticeSession = {
        ...session,
        items: normalizedItems,
        updatedAt: Date.now()
      };
      await requestResult(transaction.objectStore("sessions").put(next));
      return next;
    }
  );
  notifyPracticeChanged();
  return saved;
}

export async function savePracticeSession(session: PracticeSession): Promise<void> {
  const next = { ...session, updatedAt: Date.now() };
  await openTransaction(["sessions"], "readwrite", async (transaction) => {
    await requestResult(transaction.objectStore("sessions").put(next));
  });
  notifyPracticeChanged();
}

async function readAttempts(
  transaction: IDBTransaction,
  itemIds: string[]
): Promise<PracticeAttempt[]> {
  const store = transaction.objectStore("attempts");
  const attempts = await Promise.all(
    itemIds.map((itemId) => requestResult(store.get(itemId)) as Promise<PracticeAttempt | undefined>)
  );
  return attempts.filter((attempt): attempt is PracticeAttempt => !!attempt);
}

export async function loadAttemptsForSession(sessionId: string, itemIds: string[]): Promise<PracticeAttempt[]> {
  return openTransaction(["attempts"], "readonly", async (transaction) => {
    const attempts = await readAttempts(transaction, itemIds);
    return attempts.filter((attempt) => attempt.sessionId === sessionId);
  });
}

async function rewardAttempt(
  transaction: IDBTransaction,
  session: PracticeSession,
  attempt: PracticeAttempt,
  correct: boolean,
  validSourceIds: string[] | null,
  now: number
): Promise<PracticeAttempt> {
  const item = session.items.find((candidate) => candidate.id === attempt.itemId);
  if (!item) throw new Error("练习题目不存在");

  if (!correct) {
    return { ...attempt, confirmedAt: now, awards: [], skippedReasons: [] };
  }

  const sourceStore = transaction.objectStore("sources");
  const currentStates = (
    await Promise.all(
      item.allocations.map(
        async (allocation) =>
          (await requestResult(sourceStore.get(allocation.sourceId))) as PracticeSourceState | undefined
      )
    )
  ).filter((state): state is PracticeSourceState => !!state);
  const result = applyPracticeAwards(
    item,
    currentStates,
    validSourceIds ? new Set(validSourceIds) : null,
    now
  );
  const changedIds = new Set(result.awards.map((award) => award.sourceId));
  await Promise.all(
    result.states
      .filter((state) => changedIds.has(state.sourceId))
      .map((state) => requestResult(sourceStore.put(state)))
  );
  const awardStore = transaction.objectStore("awards");
  await Promise.all(
    result.awards.map((award) =>
      requestResult(
        awardStore.put({
          id: attempt.itemId + ":" + award.sourceId,
          itemId: attempt.itemId,
          sessionId: session.id,
          sourceId: award.sourceId,
          points: award.points,
          scoreAfter: award.scoreAfter,
          mastered: award.mastered,
          createdAt: now
        } satisfies PracticeAwardRecord)
      )
    )
  );
  return {
    ...attempt,
    confirmedAt: now,
    awards: result.awards,
    skippedReasons: result.skippedReasons
  };
}

export interface SubmitAttemptResult {
  attempt: PracticeAttempt;
  created: boolean;
}

/**
 * Creates the one score-bearing attempt for an item. The attempts store key is
 * the generated item id, so a second submit (even from another tab) returns
 * the existing record and never awards points again.
 */
export async function submitPracticeAnswer(
  sessionId: string,
  itemId: string,
  answer: PracticeAnswer,
  validSourceIds: string[] | null = null
): Promise<SubmitAttemptResult> {
  const result = await openTransaction(
    ["sessions", "attempts", "sources", "awards"],
    "readwrite",
    async (transaction) => {
      const attemptStore = transaction.objectStore("attempts");
      const existing = (await requestResult(attemptStore.get(itemId))) as PracticeAttempt | undefined;
      if (existing) return { attempt: existing, created: false };

      const session = (await requestResult(
        transaction.objectStore("sessions").get(sessionId)
      )) as PracticeSession | undefined;
      if (!session) throw new Error("练习会话不存在");
      const item = session.items.find((candidate) => candidate.id === itemId);
      if (!item) throw new Error("练习题目不存在");

      const now = Date.now();
      const objective = isAutomaticallyGraded(item.question);
      const automaticCorrect = objective ? isCorrect(item.question, answer.picked) : null;
      let attempt: PracticeAttempt = {
        itemId,
        sessionId,
        answer: { text: answer.text, picked: answer.picked },
        objective,
        automaticCorrect,
        manualCorrect: null,
        submittedAt: now,
        confirmedAt: null,
        awards: [],
        skippedReasons: []
      };
      if (objective) {
        attempt = await rewardAttempt(
          transaction,
          session,
          attempt,
          automaticCorrect === true,
          validSourceIds,
          now
        );
      }
      await requestResult(attemptStore.put(attempt));
      await requestResult(transaction.objectStore("sessions").put({ ...session, updatedAt: now }));
      return { attempt, created: true };
    }
  );
  if (result.created) notifyPracticeChanged();
  return result;
}

export async function confirmPracticeAttempt(
  sessionId: string,
  itemId: string,
  selfCorrect: boolean,
  validSourceIds: string[] | null = null
): Promise<PracticeAttempt> {
  const result = await openTransaction(
    ["sessions", "attempts", "sources", "awards"],
    "readwrite",
    async (transaction) => {
      const attemptStore = transaction.objectStore("attempts");
      const existing = (await requestResult(attemptStore.get(itemId))) as PracticeAttempt | undefined;
      if (!existing) throw new Error("首次答案尚未提交");
      if (existing.confirmedAt) return existing;
      if (existing.objective) throw new Error("客观题已在首次提交时自动结算");

      const session = (await requestResult(
        transaction.objectStore("sessions").get(sessionId)
      )) as PracticeSession | undefined;
      if (!session) throw new Error("练习会话不存在");
      const now = Date.now();
      const attempt = await rewardAttempt(
        transaction,
        session,
        { ...existing, manualCorrect: selfCorrect },
        selfCorrect,
        validSourceIds,
        now
      );
      await requestResult(attemptStore.put(attempt));
      await requestResult(transaction.objectStore("sessions").put({ ...session, updatedAt: now }));
      return attempt;
    }
  );
  notifyPracticeChanged();
  return result;
}

export async function setPracticeRetry(
  sessionId: string,
  itemId: string,
  retry: PracticeRetry | null
): Promise<void> {
  await openTransaction(["sessions", "attempts"], "readwrite", async (transaction) => {
    const session = (await requestResult(
      transaction.objectStore("sessions").get(sessionId)
    )) as PracticeSession | undefined;
    if (!session) throw new Error("练习会话不存在");
    const attempt = (await requestResult(
      transaction.objectStore("attempts").get(itemId)
    )) as PracticeAttempt | undefined;
    if (!attempt?.confirmedAt) throw new Error("首次计分结果确认后才能重答");
    const retries = { ...session.retries };
    if (retry) retries[itemId] = retry;
    else delete retries[itemId];
    await requestResult(
      transaction.objectStore("sessions").put({ ...session, retries, updatedAt: Date.now() })
    );
  });
  notifyPracticeChanged();
}

export async function resetPracticeSource(
  sourceId: string,
  questionId: string,
  operationId: string,
  wasMastered: boolean
): Promise<PracticeSourceState> {
  const state = await openTransaction(["sources"], "readwrite", async (transaction) => {
    const store = transaction.objectStore("sources");
    const current = (await requestResult(store.get(sourceId))) as PracticeSourceState | undefined;
    const next = resetSourceState(current || null, sourceId, questionId, operationId, wasMastered);
    await requestResult(store.put(next));
    return next;
  });
  notifyPracticeChanged();
  return state;
}

export async function markPracticeSourcesDeleted(sourceIds: string[]): Promise<void> {
  if (!sourceIds.length) return;
  await openTransaction(["sources"], "readwrite", async (transaction) => {
    const store = transaction.objectStore("sources");
    for (const sourceId of sourceIds) {
      const current = (await requestResult(store.get(sourceId))) as PracticeSourceState | undefined;
      if (current && !current.deleted) {
        await requestResult(store.put({ ...current, deleted: true, updatedAt: Date.now() }));
      }
    }
  });
  notifyPracticeChanged();
}

export async function completePracticeSession(sessionId: string, currentIndex: number): Promise<void> {
  await openTransaction(["sessions"], "readwrite", async (transaction) => {
    const store = transaction.objectStore("sessions");
    const session = (await requestResult(store.get(sessionId))) as PracticeSession | undefined;
    if (!session) return;
    await requestResult(
      store.put({
        ...session,
        currentIndex,
        completedAt: currentIndex >= session.items.length ? Date.now() : null,
        updatedAt: Date.now()
      })
    );
  });
  notifyPracticeChanged();
}
