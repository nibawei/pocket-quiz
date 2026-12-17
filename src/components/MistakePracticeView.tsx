import { useEffect, useMemo, useState } from "react";
import type {
  AISettings,
  Mistake,
  PracticeDraftItem,
  PracticeItem,
  PracticePlanSlot,
  PracticeSession,
  Question
} from "../types";
import { generateTargetedPractice, getAIErrorMessage } from "../lib/ai";
import {
  MAX_PRACTICE_BATCH,
  MASTERY_SCORE,
  normalizePracticePoints
} from "../lib/mistakePractice";
import {
  PRACTICE_CHANGED_EVENT,
  initializePracticeSources,
  loadPracticeSnapshot,
  startPracticeSession,
  type PracticeStoreSnapshot
} from "../lib/mistakePracticeStore";
import { fmtDateTime } from "../lib/utils";
import { uid } from "../lib/utils";
import { MathText } from "./MathText";
import { PracticeRunner } from "./PracticeRunner";

interface MistakePracticeViewProps {
  mistakes: Mistake[];
  aiReady: boolean;
  aiSettings: AISettings;
  initialSelectedIds: string[];
  onOpenAISettings: () => void;
  onSyncMistakes: (scores: Array<{ id: string; score: number; cycle: number; mastered: boolean }>) => void;
  onAddWrong: (question: Question, title: string) => Promise<void>;
}

interface StoredScore {
  score: number;
  cycle: number;
  mastered: boolean;
  deleted: boolean;
}

export function MistakePracticeView({
  mistakes,
  aiReady,
  aiSettings,
  initialSelectedIds,
  onOpenAISettings,
  onSyncMistakes,
  onAddWrong
}: MistakePracticeViewProps) {
  const [snapshot, setSnapshot] = useState<PracticeStoreSnapshot>({
    sources: [],
    sessions: [],
    attempts: [],
    awards: []
  });
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    initialSelectedIds.filter((id) => mistakes.some((mistake) => mistake.id === id))
  );
  const [subjectFilter, setSubjectFilter] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [search, setSearch] = useState("");
  const [slots, setSlots] = useState<PracticePlanSlot[]>([]);
  const [drafts, setDrafts] = useState<PracticeDraftItem[] | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [session, setSession] = useState<PracticeSession | null>(null);

  const mistakeKey = mistakes.map((mistake) => mistake.id).join("|");

  async function refresh(includeInitialization = false): Promise<void> {
    try {
      if (includeInitialization) {
        await initializePracticeSources(
          mistakes.map((mistake) => ({
            sourceId: mistake.id,
            questionId: mistake.questionId || mistake.id,
            mastered: !!mistake.mastered
          }))
        );
      }
      const next = await loadPracticeSnapshot();
      setSnapshot(next);
      onSyncMistakes(
        next.sources
          .filter((state) => mistakes.some((mistake) => mistake.id === state.sourceId))
          .map((state) => ({
            id: state.sourceId,
            score: state.score,
            cycle: state.cycle,
            mastered: state.mastered
          }))
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法读取错题练习数据");
    }
  }

  useEffect(() => {
    void refresh(true);
    const handleChange = () => void refresh(false);
    window.addEventListener(PRACTICE_CHANGED_EVENT, handleChange);
    return () => window.removeEventListener(PRACTICE_CHANGED_EVENT, handleChange);
    // Source identity changes only when the mistake collection changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mistakeKey]);

  useEffect(() => {
    const validInitial = initialSelectedIds.filter((id) => mistakes.some((mistake) => mistake.id === id));
    if (!validInitial.length) return;
    setSelectedIds((current) => Array.from(new Set([...current, ...validInitial])));
    setSlots((current) =>
      current.length ? current : [{ key: uid(), sourceIds: Array.from(new Set(validInitial)) }]
    );
  }, [initialSelectedIds.join("|")]);

  const scores = useMemo(() => {
    const map = new Map<string, StoredScore>();
    for (const state of snapshot.sources) {
      map.set(state.sourceId, {
        score: state.score,
        cycle: state.cycle,
        mastered: state.mastered,
        deleted: state.deleted
      });
    }
    return map;
  }, [snapshot.sources]);

  const subjects = useMemo(
    () => Array.from(new Set(mistakes.map((mistake) => mistake.subject || "未分类"))),
    [mistakes]
  );
  const tags = useMemo(
    () => Array.from(new Set(mistakes.flatMap((mistake) => mistake.tags || []))).sort(),
    [mistakes]
  );
  const filtered = mistakes.filter((mistake) => {
    if (subjectFilter && (mistake.subject || "未分类") !== subjectFilter) return false;
    if (tagFilter && !(mistake.tags || []).includes(tagFilter)) return false;
    const keyword = search.trim().toLowerCase();
    if (!keyword) return true;
    return (
      mistake.id.toLowerCase().includes(keyword) ||
      (mistake.ocrText || "").toLowerCase().includes(keyword) ||
      (mistake.code || "").toLowerCase().includes(keyword) ||
      (mistake.tags || []).some((tag) => tag.toLowerCase().includes(keyword))
    );
  });
  const selectedSet = new Set(selectedIds);
  const stateOf = (mistake: Mistake): StoredScore =>
    scores.get(mistake.id) || {
      score: mistake.mastered ? MASTERY_SCORE : 0,
      cycle: 1,
      mastered: !!mistake.mastered,
      deleted: false
    };
  const activeSessions = snapshot.sessions
    .filter((candidate) => !candidate.completedAt)
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const recentAwards = [...snapshot.awards].sort((a, b) => b.createdAt - a.createdAt).slice(0, 20);

  function toggleSelection(id: string): void {
    setDrafts(null);
    if (selectedSet.has(id)) {
      const next = selectedIds.filter((selectedId) => selectedId !== id);
      setSelectedIds(next);
      setSlots((current) =>
        current.map((slot) => ({
          ...slot,
          sourceIds: slot.sourceIds.filter((sourceId) => sourceId !== id)
        }))
      );
      return;
    }
    setSelectedIds((current) => [...current, id]);
    setSlots((current) =>
      current.length
        ? current
        : [
            {
              key: uid(),
              sourceIds: [id]
            }
          ]
    );
  }

  function addSlot(): void {
    if (slots.length >= MAX_PRACTICE_BATCH || !selectedIds.length) return;
    setDrafts(null);
    setSlots((current) => [...current, { key: uid(), sourceIds: selectedIds.slice() }]);
  }

  function toggleSlotSource(slotKey: string, sourceId: string): void {
    setDrafts(null);
    setSlots((current) =>
      current.map((slot) =>
        slot.key !== slotKey
          ? slot
          : {
              ...slot,
              sourceIds: slot.sourceIds.includes(sourceId)
                ? slot.sourceIds.filter((id) => id !== sourceId)
                : [...slot.sourceIds, sourceId]
            }
      )
    );
  }

  async function generate(): Promise<void> {
    const usableSlots = slots.filter((slot) => slot.sourceIds.length);
    if (!usableSlots.length) {
      setError("请先为一个练习槽位选择至少一道源错题");
      return;
    }
    setGenerating(true);
    setError("");
    try {
      const generated = await generateTargetedPractice(aiSettings, usableSlots, mistakes);
      setDrafts(generated);
    } catch (cause) {
      setError(getAIErrorMessage(cause));
    } finally {
      setGenerating(false);
    }
  }

  function updateDraftPoint(itemId: string, sourceId: string, value: number): void {
    setDrafts((current) =>
      current
        ? current.map((item) =>
            item.id !== itemId
              ? item
              : {
                  ...item,
                  allocations: item.allocations.map((allocation) =>
                    allocation.sourceId === sourceId
                      ? { ...allocation, points: normalizePracticePoints(value) }
                      : allocation
                  )
                }
          )
        : current
    );
  }

  async function start(): Promise<void> {
    if (!drafts?.length) return;
    setGenerating(true);
    setError("");
    try {
      const items: PracticeItem[] = drafts.map((draft) => {
        const sources = draft.sources.map((source) => {
          const mistake = mistakes.find((candidate) => candidate.id === source.id);
          return {
            ...source,
            mastered: mistake ? stateOf(mistake).mastered : source.mastered
          };
        });
        return {
          id: draft.id,
          question: { ...draft.question, id: draft.question.id || uid() },
          title: draft.title,
          sources,
          allocations: draft.allocations.map((allocation) => {
            const source = sources.find((candidate) => candidate.id === allocation.sourceId);
            const state = source
              ? stateOf(mistakes.find((mistake) => mistake.id === source.id)!)
              : { score: 0, cycle: 1, mastered: false, deleted: false };
            return {
              sourceId: allocation.sourceId,
              points: state.mastered ? 0 : normalizePracticePoints(allocation.points),
              cycle: state.cycle
            };
          })
        };
      });
      const raw: PracticeSession = {
        id: uid(),
        title: "错题练习 · " + (new Date().getMonth() + 1) + "月" + new Date().getDate() + "日",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        currentIndex: 0,
        completedAt: null,
        items,
        retries: {}
      };
      const started = await startPracticeSession(
        raw,
        items.flatMap((item) =>
          item.sources.map((source) => ({
            sourceId: source.id,
            questionId: source.questionId,
            mastered: source.mastered
          }))
        )
      );
      setDrafts(null);
      setSession(started);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法开始练习");
    } finally {
      setGenerating(false);
    }
  }

  if (session) {
    return (
      <PracticeRunner
        key={session.id}
        session={session}
        mistakes={mistakes}
        onExit={() => {
          setSession(null);
          void refresh(false);
        }}
        onAddWrong={onAddWrong}
      />
    );
  }

  return (
    <>
      <div className="stat-row practice-stats">
        <div className="stat">
          <b>{mistakes.length}</b>
          <span>错题总数</span>
        </div>
        <div className="stat">
          <b>{mistakes.filter((mistake) => stateOf(mistake).mastered).length}</b>
          <span>已掌握</span>
        </div>
        <div className="stat">
          <b>
            {missionsScore(mistakes, stateOf)} / {mistakes.length * MASTERY_SCORE}
          </b>
          <span>掌握分合计</span>
        </div>
      </div>

      {activeSessions.length > 0 && (
        <section className="practice-panel">
          <h3>可恢复练习</h3>
          {activeSessions.slice(0, 3).map((candidate) => (
            <div className="practice-resume-row" key={candidate.id}>
              <div>
                <b>{candidate.title}</b>
                <span>
                  {candidate.currentIndex + 1} / {candidate.items.length} · {fmtDateTime(candidate.updatedAt)}
                </span>
              </div>
              <button type="button" className="primary-btn" onClick={() => setSession(candidate)}>
                继续
              </button>
            </div>
          ))}
        </section>
      )}

      <section className="practice-panel">
        <div className="practice-panel-head">
          <div>
            <h3>从错题本自由选题</h3>
            <p>筛选只影响当前列表，已经跨学科勾选的错题不会被取消。</p>
          </div>
          <span>{selectedIds.length} 道已选</span>
        </div>
        <div className="practice-filters">
          <input
            type="search"
            value={search}
            placeholder="搜索题干、编号或 ID"
            onChange={(event) => setSearch(event.target.value)}
          />
          <select value={subjectFilter} onChange={(event) => setSubjectFilter(event.target.value)}>
            <option value="">全部学科</option>
            {subjects.map((subject) => (
              <option key={subject} value={subject}>
                {subject}
              </option>
            ))}
          </select>
          <select
            value={tagFilter}
            onChange={(event) => setTagFilter(event.target.value)}
            aria-label="按分类标签筛选"
          >
            <option value="">全部标签</option>
            {tags.map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </select>
        </div>
        <div className="practice-source-list">
          {!filtered.length && <div className="empty">没有符合条件的错题</div>}
          {filtered.map((mistake) => {
            const score = stateOf(mistake);
            return (
              <label className={"practice-select-row" + (selectedSet.has(mistake.id) ? " selected" : "")} key={mistake.id}>
                <input
                  type="checkbox"
                  checked={selectedSet.has(mistake.id)}
                  onChange={() => toggleSelection(mistake.id)}
                />
                <div>
                  <div className="practice-source-meta">
                    <code>{mistake.id}</code>
                    <span>{mistake.subject || "未分类"}</span>
                    {(mistake.tags || []).map((tag) => (
                      <span className="practice-tag" key={tag}>
                        #{tag}
                      </span>
                    ))}
                    {score.mastered && <em>已掌握</em>}
                  </div>
                  <div className="practice-source-text">
                    <MathText text={mistake.ocrText || "（无题干）"} />
                  </div>
                </div>
                <div className="practice-score">
                  <b>{score.score}</b>
                  <span>/ 100</span>
                  <i style={{ width: score.score + "%" }} />
                </div>
              </label>
            );
          })}
        </div>
      </section>

      {selectedIds.length > 0 && !drafts && (
        <section className="practice-panel">
          <div className="practice-panel-head">
            <div>
              <h3>配置练习槽位</h3>
              <p>每个槽位生成一道题。一个槽位可关联多道错题，同一错题也可用于多个槽位。</p>
            </div>
            <button
              type="button"
              className="ghost-btn"
              disabled={slots.length >= MAX_PRACTICE_BATCH}
              onClick={addSlot}
            >
              新增槽位
            </button>
          </div>
          {slots.map((slot, index) => (
            <div className="practice-slot" key={slot.key}>
              <div className="practice-slot-head">
                <b>槽位 {index + 1}</b>
                {slots.length > 1 && (
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => {
                      setDrafts(null);
                      setSlots((current) => current.filter((item) => item.key !== slot.key));
                    }}
                  >
                    删除
                  </button>
                )}
              </div>
              <div className="practice-slot-sources">
                {selectedIds.map((sourceId) => {
                  const mistake = mistakes.find((item) => item.id === sourceId);
                  if (!mistake) return null;
                  const score = stateOf(mistake);
                  return (
                    <label key={sourceId} className={slot.sourceIds.includes(sourceId) ? "selected" : ""}>
                      <input
                        type="checkbox"
                        checked={slot.sourceIds.includes(sourceId)}
                        onChange={() => toggleSlotSource(slot.key, sourceId)}
                      />
                      <span>{mistake.ocrText || sourceId}</span>
                      <small>
                        {score.mastered ? "已掌握 · 只复习" : score.score + " 分"} · {sourceId}
                      </small>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
          {aiReady ? (
            <button
              type="button"
              className="primary-btn"
              disabled={generating || !slots.some((slot) => slot.sourceIds.length)}
              onClick={() => void generate()}
            >
              {generating ? "AI 正在按槽位出题…" : "按槽位生成 1–20 道练习"}
            </button>
          ) : (
            <div className="practice-ai-blocked">
              <span>配置 AI 后才能生成新题；已有练习仍可继续。</span>
              <button type="button" className="ghost-btn" onClick={onOpenAISettings}>
                前往 AI 设置
              </button>
            </div>
          )}
        </section>
      )}

      {drafts && (
        <section className="practice-panel">
          <div className="practice-panel-head">
            <div>
              <h3>生成结果校对</h3>
              <p>槽位与源 ID 已通过校验并锁定；开始前可以调整分值或重新生成。</p>
            </div>
            <span>{drafts.length} 道</span>
          </div>
          {drafts.map((draft, index) => (
            <article className="practice-draft" key={draft.id}>
              <div className="practice-draft-head">
                <b>{index + 1}</b>
                <code>题目 ID {draft.question.id}</code>
              </div>
              <div className="qz-stem">
                <MathText text={draft.question.stem} />
              </div>
              {draft.question.options.length > 0 && (
                <div className="hint">{draft.question.options.join("　")}</div>
              )}
              <div className="hint">
                参考答案：<MathText text={draft.question.answer} />
              </div>
              {draft.sources.map((source) => {
                const allocation = draft.allocations.find((item) => item.sourceId === source.id);
                const mistake = mistakes.find((item) => item.id === source.id);
                const mastered = mistake ? stateOf(mistake).mastered : source.mastered;
                return (
                  <div className="practice-draft-source" key={source.id}>
                    <div>
                      <code>{source.id}</code>
                      <span>{source.stem}</span>
                    </div>
                    {mastered ? (
                      <em>已掌握 · 不计分</em>
                    ) : (
                      <label>
                        答对加
                        <input
                          type="number"
                          min={1}
                          max={100}
                          step={1}
                          value={allocation?.points || 1}
                          onChange={(event) =>
                            updateDraftPoint(draft.id, source.id, Number(event.target.value))
                          }
                        />
                        分
                      </label>
                    )}
                  </div>
                );
              })}
            </article>
          ))}
          <div className="row-actions">
            <button type="button" className="ghost-btn" disabled={generating} onClick={() => void generate()}>
              重新生成
            </button>
            <button type="button" className="primary-btn" disabled={generating} onClick={() => void start()}>
              确认无误，开始练习
            </button>
          </div>
        </section>
      )}

      {error && <div className="ai-message error">{error}</div>}

      {recentAwards.length > 0 && (
        <section className="practice-panel">
          <h3>最近得分记录</h3>
          <div className="practice-award-list">
            {recentAwards.map((award) => (
              <div key={award.id}>
                <code>{award.sourceId}</code>
                <b>+{award.points}</b>
                <span>
                  当前 {award.scoreAfter} 分{award.mastered ? " · 已掌握" : ""} · {fmtDateTime(award.createdAt)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function missionsScore(
  mistakes: Mistake[],
  stateOf: (mistake: Mistake) => StoredScore
): number {
  return mistakes.reduce((sum, mistake) => sum + stateOf(mistake).score, 0);
}
