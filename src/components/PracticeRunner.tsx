import { useEffect, useMemo, useRef, useState } from "react";
import type {
  Mistake,
  PracticeAnswer,
  PracticeAttempt,
  PracticeRetry,
  PracticeSession,
  Question
} from "../types";
import { isCorrect } from "../lib/quiz";
import {
  PRACTICE_CHANGED_EVENT,
  completePracticeSession,
  confirmPracticeAttempt,
  loadAttemptsForSession,
  setPracticeRetry,
  submitPracticeAnswer
} from "../lib/mistakePracticeStore";
import { MathText } from "./MathText";

interface PracticeRunnerProps {
  session: PracticeSession;
  mistakes: Mistake[];
  onExit: () => void;
  onAddWrong: (question: Question, title: string) => Promise<void>;
}

const EMPTY_RETRY: PracticeRetry = {
  answer: { text: "", picked: null },
  submitted: false,
  revealed: false,
  selfCorrect: null
};

function AnswerInput({
  question,
  answer,
  disabled,
  onChange
}: {
  question: Question;
  answer: PracticeAnswer;
  disabled: boolean;
  onChange: (answer: PracticeAnswer) => void;
}) {
  if (question.type === "choice") {
    return (
      <div className="opts">
        {(question.options || []).map((option, index) => {
          const letter = String.fromCharCode(65 + index);
          return (
            <button
              key={letter}
              type="button"
              className={"opt" + (answer.picked === letter ? " picked" : "")}
              disabled={disabled}
              onClick={() => onChange({ text: "", picked: letter })}
            >
              <span className="letter">{letter}</span>
              <span className="txt">
                <MathText text={String(option).replace(/^[A-Da-d][.、)）]\s*/, "")} />
              </span>
            </button>
          );
        })}
      </div>
    );
  }
  if (question.type === "judge") {
    return (
      <div className="opts judge">
        {[
          ["对", "正确"],
          ["错", "错误"]
        ].map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={"opt" + (answer.picked === value ? " picked" : "")}
            disabled={disabled}
            onClick={() => onChange({ text: "", picked: value })}
          >
            <span className="letter">{value === "对" ? "√" : "×"}</span>
            <span className="txt">{label}</span>
          </button>
        ))}
      </div>
    );
  }
  return (
    <textarea
      className="practice-answer-input"
      rows={question.type === "essay" ? 6 : 2}
      value={answer.text}
      disabled={disabled}
      placeholder={question.type === "essay" ? "写下解答过程或要点" : "填写答案"}
      onChange={(event) => onChange({ text: event.target.value, picked: null })}
    />
  );
}

function answerReady(question: Question, answer: PracticeAnswer): boolean {
  if (question.type === "choice" || question.type === "judge") return !!answer.picked;
  return answer.text.trim().length > 0;
}

function AnswerDisplay({ question }: { question: Question }) {
  return (
    <div className="answer-box ok">
      <div className="ah">参考答案</div>
      <div className="av">
        <MathText text={question.answer || "（未填写答案）"} />
      </div>
      {question.explain && (
        <div className="ae">
          解析：<MathText text={question.explain} />
        </div>
      )}
    </div>
  );
}

export function PracticeRunner({ session: initialSession, mistakes, onExit, onAddWrong }: PracticeRunnerProps) {
  const [session, setSession] = useState(initialSession);
  const [attempts, setAttempts] = useState<Record<string, PracticeAttempt>>({});
  const [draft, setDraft] = useState<PracticeAnswer>({ text: "", picked: null });
  const [manualGrade, setManualGrade] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [addedIds, setAddedIds] = useState<Set<string>>(() => new Set());
  const retryWriteQueue = useRef<Promise<void>>(Promise.resolve());
  const addingIdsRef = useRef<Set<string>>(new Set());

  const validSourceIds = useMemo(() => mistakes.map((mistake) => mistake.id), [mistakes]);

  async function refreshAttempts(current = session): Promise<void> {
    const loaded = await loadAttemptsForSession(current.id, current.items.map((item) => item.id));
    setAttempts(Object.fromEntries(loaded.map((attempt) => [attempt.itemId, attempt])));
  }

  useEffect(() => {
    void refreshAttempts(initialSession);
    const handleChange = () => void refreshAttempts(initialSession);
    window.addEventListener(PRACTICE_CHANGED_EVENT, handleChange);
    return () => window.removeEventListener(PRACTICE_CHANGED_EVENT, handleChange);
    // The item IDs and session ID define the attempt collection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSession.id, initialSession.items.map((item) => item.id).join("|")]);

  useEffect(() => {
    setDraft({ text: "", picked: null });
    setManualGrade(null);
    setError("");
  }, [session.currentIndex]);

  const item = session.items[session.currentIndex];
  const attempt = item ? attempts[item.id] : undefined;
  const retry = item ? session.retries[item.id] : undefined;
  const completed = session.currentIndex >= session.items.length;

  if (completed) {
    const awards = Object.values(attempts).flatMap((entry) => entry.awards);
    const total = awards.reduce((sum, award) => sum + award.points, 0);
    return (
      <div className="card practice-result">
        <div className="result">
          <div className="score">
            +{total}
            <small>分</small>
          </div>
          <div className="lbl">首次计分结算合计</div>
          <div className="practice-result-actions">
            <button type="button" className="primary-btn" onClick={onExit}>
              返回错题练习
            </button>
          </div>
        </div>
      </div>
    );
  }

  async function submitFirst(): Promise<void> {
    if (!item || !answerReady(item.question, draft) || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await submitPracticeAnswer(session.id, item.id, draft, validSourceIds);
      setAttempts((current) => ({ ...current, [item.id]: result.attempt }));
      setDraft(result.attempt.answer);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "提交失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  async function confirmManual(): Promise<void> {
    if (!item || manualGrade === null || busy) return;
    setBusy(true);
    setError("");
    try {
      const confirmed = await confirmPracticeAttempt(session.id, item.id, manualGrade, validSourceIds);
      setAttempts((current) => ({ ...current, [item.id]: confirmed }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "确认失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  async function updateRetry(next: PracticeRetry | null): Promise<void> {
    if (!item) return;
    const retries = { ...session.retries };
    if (next) retries[item.id] = next;
    else delete retries[item.id];
    setSession((current) => ({ ...current, retries }));
    setError("");
    retryWriteQueue.current = retryWriteQueue.current
      .then(() => setPracticeRetry(session.id, item.id, next))
      .catch((cause) => {
        setError(cause instanceof Error ? cause.message : "无法保存重答");
      });
    try {
      await retryWriteQueue.current;
    } catch {
      // The queue has already surfaced the persistence error.
    }
  }

  async function next(): Promise<void> {
    const nextIndex = session.currentIndex + 1;
    await completePracticeSession(session.id, nextIndex);
    setSession((current) => ({
      ...current,
      currentIndex: nextIndex,
      completedAt: nextIndex >= current.items.length ? Date.now() : null
    }));
  }

  async function addWrong(): Promise<void> {
    if (!item || addedIds.has(item.id) || addingIdsRef.current.has(item.id)) return;
    addingIdsRef.current.add(item.id);
    try {
      setAddedIds((current) => new Set(current).add(item.id));
      await onAddWrong(item.question, item.title);
    } finally {
      addingIdsRef.current.delete(item.id);
    }
  }

  const firstConfirmed = !!attempt?.confirmedAt;
  const pendingManual = !!attempt && !attempt.confirmedAt && !attempt.objective;
  const objectiveCorrect =
    retry?.submitted && item
      ? item.question.type === "choice" || item.question.type === "judge"
        ? isCorrect(item.question, retry.answer.picked)
        : null
      : null;

  return (
    <>
      <div className="practice-runner-head">
        <div>
          <b>{item.title}</b>
          <span>
            {session.currentIndex + 1} / {session.items.length}
          </span>
        </div>
        <button type="button" className="ghost-btn" onClick={onExit}>
          暂存并返回
        </button>
      </div>

      <div className="card practice-card">
        <div className="qz-head">
          <span className="qz-type">错题练习</span>
          <span className="qz-count">题目 ID：{item.id}</span>
        </div>
        <div className="practice-sources">
          {item.sources.map((source) => {
            const allocation = item.allocations.find((entry) => entry.sourceId === source.id);
            const currentSource = mistakes.find((mistake) => mistake.id === source.id);
            const currentlyMastered = !!currentSource?.mastered || source.mastered;
            const cycleChanged =
              !!allocation &&
              currentSource?.practiceCycle != null &&
              currentSource.practiceCycle !== allocation.cycle;
            return (
              <div key={source.id} className="practice-source-chip">
                <b>源 ID {source.id}</b>
                <span>{source.stem}</span>
                <em>
                  {cycleChanged
                    ? "已重新加入 · 本批旧题不计分"
                    : currentlyMastered || !allocation?.points
                    ? "已掌握 · 只复习"
                    : "首次答对 +" + allocation.points + " 分"}
                </em>
              </div>
            );
          })}
        </div>
        <div className="qz-stem">
          <MathText text={item.question.stem} />
        </div>

        {!attempt ? (
          <>
            <div className="hint">首次正式提交后答案将锁定并消费计分资格；以后可以重答，但不会再次加分。</div>
            <AnswerInput
              question={item.question}
              answer={draft}
              disabled={busy}
              onChange={setDraft}
            />
            <button
              type="button"
              className="primary-btn"
              disabled={busy || !answerReady(item.question, draft)}
              onClick={() => void submitFirst()}
            >
              正式提交首次答案
            </button>
          </>
        ) : pendingManual ? (
          <>
            <div className="practice-frozen-answer">
              <b>已锁定的首次答案</b>
              <span>{attempt.answer.text}</span>
            </div>
            <AnswerDisplay question={item.question} />
            <div className="addbox">
              <span>对照参考答案，首次作答做对了吗？</span>
              <button
                type="button"
                className={manualGrade === true ? "picked-grade" : undefined}
                disabled={busy}
                onClick={() => setManualGrade(true)}
              >
                首次做对
              </button>
              <button
                type="button"
                className={manualGrade === false ? "picked-grade danger" : "danger"}
                disabled={busy}
                onClick={() => setManualGrade(false)}
              >
                首次做错
              </button>
            </div>
            <button
              type="button"
              className="primary-btn"
              disabled={busy || manualGrade === null}
              onClick={() => void confirmManual()}
            >
              确认首次计分结果
            </button>
          </>
        ) : firstConfirmed ? (
          <>
            <div className="practice-frozen-answer">
              <b>首次答案（已锁定）</b>
              <span>{attempt.objective ? attempt.answer.picked : attempt.answer.text}</span>
            </div>
            <AnswerDisplay question={item.question} />
            <div className={"answer-box " + (attempt.manualCorrect === true || attempt.automaticCorrect ? "ok" : "no")}>
              <div className="ah">
                {attempt.manualCorrect === true || attempt.automaticCorrect
                  ? "首次作答正确 · 计分已结算"
                  : "首次作答错误 · 本次不加分"}
              </div>
            </div>
            {attempt.awards.length > 0 && (
              <div className="practice-awards">
                {attempt.awards.map((award) => (
                  <span key={award.sourceId}>
                    源 {award.sourceId} +{award.points}，当前 {award.scoreAfter} 分
                    {award.mastered ? " · 已掌握" : ""}
                  </span>
                ))}
              </div>
            )}
            {attempt.skippedReasons.length > 0 && (
              <div className="hint">未加分明细：{attempt.skippedReasons.join("；")}</div>
            )}

            {retry ? (
              <div className="practice-retry">
                <div className="practice-retry-head">
                  <b>不计分重答</b>
                  <button type="button" className="ghost-btn" onClick={() => void updateRetry(null)}>
                    结束重答
                  </button>
                </div>
                {!retry.submitted ? (
                  <>
                    <AnswerInput
                      question={item.question}
                      answer={retry.answer}
                      disabled={busy}
                      onChange={(answer) => void updateRetry({ ...retry, answer })}
                    />
                    <button
                      type="button"
                      className="primary-btn"
                      disabled={busy || !answerReady(item.question, retry.answer)}
                      onClick={() =>
                        void updateRetry({
                          ...retry,
                          submitted: true,
                          revealed: true
                        })
                      }
                    >
                      提交重答（不计分）
                    </button>
                  </>
                ) : (
                  <>
                    <div className="practice-frozen-answer">
                      <b>重答内容</b>
                      <span>{retry.answer.text || retry.answer.picked}</span>
                    </div>
                    <AnswerDisplay question={item.question} />
                    {objectiveCorrect !== null ? (
                      <div className={"answer-box " + (objectiveCorrect ? "ok" : "no")}>
                        <div className="ah">{objectiveCorrect ? "重答正确 · 不计分" : "重答错误 · 不计分"}</div>
                      </div>
                    ) : (
                      <div className="addbox">
                        <span>本次重答自我评估（不计分）</span>
                        <button
                          type="button"
                          className={retry.selfCorrect === true ? "picked-grade" : undefined}
                          onClick={() => void updateRetry({ ...retry, selfCorrect: true })}
                        >
                          做对了
                        </button>
                        <button
                          type="button"
                          className={retry.selfCorrect === false ? "picked-grade danger" : "danger"}
                          onClick={() => void updateRetry({ ...retry, selfCorrect: false })}
                        >
                          做错了
                        </button>
                      </div>
                    )}
                    {(objectiveCorrect === false || retry.selfCorrect === false) && !addedIds.has(item.id) && (
                      <button type="button" className="ghost-btn" onClick={() => void addWrong()}>
                        将这道错题再次加入错题本
                      </button>
                    )}
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() => void updateRetry(EMPTY_RETRY)}
                    >
                      再练一次（不计分）
                    </button>
                  </>
                )}
              </div>
            ) : (
              <div className="row-actions">
                <button type="button" className="ghost-btn" onClick={() => void updateRetry(EMPTY_RETRY)}>
                  不计分重答
                </button>
                {!(attempt.manualCorrect === true || attempt.automaticCorrect) && !addedIds.has(item.id) && (
                  <button type="button" className="ghost-btn" onClick={() => void addWrong()}>
                    再次加入错题本
                  </button>
                )}
              </div>
            )}
          </>
        ) : null}

        {error && <div className="ai-message error">{error}</div>}
      </div>

      {firstConfirmed && !retry && (
        <button type="button" className="primary-btn" onClick={() => void next()}>
          {session.currentIndex === session.items.length - 1 ? "查看本批结果" : "下一题"}
        </button>
      )}
    </>
  );
}
