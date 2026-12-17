import type {
  PracticeAllocation,
  PracticeAward,
  PracticeItem,
  PracticeSession,
  PracticeSourceSnapshot,
  PracticeSourceState,
  Question
} from "../types";
import { uid } from "./utils";

export const MAX_PRACTICE_BATCH = 20;
export const MASTERY_SCORE = 100;

export function normalizePracticePoints(value: unknown): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 1;
  return Math.min(100, Math.max(1, Math.trunc(numeric)));
}

export function isAutomaticallyGraded(question: Question): boolean {
  return question.type === "choice" || question.type === "judge";
}

export function sourceIsScored(source: PracticeSourceSnapshot): boolean {
  return !source.mastered;
}

export function createPracticeSession(title: string, items: PracticeItem[], now = Date.now()): PracticeSession {
  return {
    id: uid(),
    title,
    createdAt: now,
    updatedAt: now,
    currentIndex: 0,
    completedAt: null,
    items,
    retries: {}
  };
}

export interface AwardResult {
  states: PracticeSourceState[];
  awards: PracticeAward[];
  skippedReasons: string[];
}

/**
 * Applies one confirmed correct attempt exactly once. The caller must have
 * read the attempt and states in the same database transaction.
 */
export function applyPracticeAwards(
  item: PracticeItem,
  currentStates: PracticeSourceState[],
  validSourceIds: ReadonlySet<string> | null,
  now = Date.now()
): AwardResult {
  const byId = new Map(currentStates.map((state) => [state.sourceId, { ...state }]));
  const awards: PracticeAward[] = [];
  const skippedReasons: string[] = [];

  for (const allocation of item.allocations) {
    const state = byId.get(allocation.sourceId);
    if (!state) {
      skippedReasons.push(allocation.sourceId + "：源状态不存在");
      continue;
    }
    if (state.deleted || (validSourceIds && !validSourceIds.has(allocation.sourceId))) {
      skippedReasons.push(allocation.sourceId + "：源错题已删除");
      continue;
    }
    if (state.cycle !== allocation.cycle) {
      skippedReasons.push(allocation.sourceId + "：已重新加入，旧周期不再计分");
      continue;
    }
    if (state.mastered || state.score >= MASTERY_SCORE) {
      skippedReasons.push(allocation.sourceId + "：已掌握，只作复习");
      continue;
    }
    const amount = Math.min(Math.max(0, allocation.points), MASTERY_SCORE - state.score);
    if (amount <= 0) {
      skippedReasons.push(allocation.sourceId + "：当前为复习关联");
      continue;
    }
    state.score += amount;
    state.mastered = state.score >= MASTERY_SCORE;
    state.updatedAt = now;
    byId.set(state.sourceId, state);
    awards.push({
      sourceId: state.sourceId,
      points: amount,
      scoreAfter: state.score,
      mastered: state.mastered
    });
  }

  return {
    states: Array.from(byId.values()),
    awards,
    skippedReasons
  };
}

export function allocationsForItem(
  sourceIds: string[],
  pointBySource: Record<string, number>,
  states: PracticeSourceState[]
): PracticeAllocation[] {
  const stateBySource = new Map(states.map((state) => [state.sourceId, state]));
  return sourceIds.map((sourceId) => {
    const state = stateBySource.get(sourceId);
    return {
      sourceId,
      points: state?.mastered ? 0 : normalizePracticePoints(pointBySource[sourceId] ?? 1),
      cycle: state?.cycle ?? 1
    };
  });
}

export function defaultSourceState(
  sourceId: string,
  questionId: string,
  wasMastered: boolean,
  now = Date.now()
): PracticeSourceState {
  return {
    sourceId,
    questionId,
    cycle: 1,
    score: wasMastered ? MASTERY_SCORE : 0,
    mastered: wasMastered,
    deleted: false,
    updatedAt: now
  };
}

export function resetSourceState(
  current: PracticeSourceState | null,
  sourceId: string,
  questionId: string,
  operationId: string,
  wasMastered: boolean,
  now = Date.now()
): PracticeSourceState {
  const base = current || defaultSourceState(sourceId, questionId, wasMastered, now);
  if (base.lastResetOperationId === operationId) return base;
  return {
    ...base,
    questionId,
    cycle: base.cycle + 1,
    score: 0,
    mastered: false,
    deleted: false,
    updatedAt: now,
    lastResetOperationId: operationId
  };
}

export function draftTitle(now = new Date()): string {
  return "错题练习 · " + (now.getMonth() + 1) + "月" + now.getDate() + "日";
}
