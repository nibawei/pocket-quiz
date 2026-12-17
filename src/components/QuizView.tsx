import type { QuizState } from "../types";
import { MathText } from "./MathText";

interface QuizHint {
  text: string;
  loading: boolean;
  error: string;
}

interface QuizViewProps {
  state: QuizState;
  aiReady: boolean;
  hint: QuizHint | null;
  onPick: (option: string) => void;
  onConfirm: () => void;
  onShow: () => void;
  onAddWrong: () => void;
  onGotRight: () => void;
  onNoAdd: () => void;
  onNext: () => void;
  onQuit: () => void;
  onRequestHint: () => void;
}

export function QuizView({
  state,
  aiReady,
  hint,
  onPick,
  onConfirm,
  onShow,
  onAddWrong,
  onGotRight,
  onNoAdd,
  onNext,
  onQuit,
  onRequestHint
}: QuizViewProps) {
  const question = state.list[state.idx];
  const total = state.list.length;
  const typeLabel =
    question.type === "choice"
      ? "选择题"
      : question.type === "judge"
        ? "判断题"
        : question.type === "fill"
          ? "填空题"
          : "解答题";
  const reviewType = question.type === "essay" || question.type === "fill";

  return (
    <>
      <div className="qz-progress">
        <i style={{ width: Math.round((state.idx / total) * 100) + "%" }} />
      </div>

      <div className="card">
        <div className="qz-head">
          <span className="qz-type">{typeLabel}</span>
          <span className="qz-count">
            {state.idx + 1} / {total}
          </span>
        </div>
        <div className="qz-stem">
          <MathText text={question.stem} />
        </div>

        {!state.revealed ? (
          <>
            {question.type === "choice" && (
              <>
                <div className="opts">
                  {(question.options || []).map((option, index) => {
                    const letter = String.fromCharCode(65 + index);
                    return (
                      <button
                        key={letter}
                        type="button"
                        className={"opt" + (state.picked === letter ? " picked" : "")}
                        data-opt={letter}
                        onClick={() => onPick(letter)}
                      >
                        <span className="letter">{letter}</span>
                        <span className="txt">
                          <MathText text={String(option).replace(/^[A-Da-d][\.、\)）]\s*/, "")} />
                        </span>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="primary-btn"
                  id="confirmBtn"
                  disabled={!state.picked}
                  onClick={onConfirm}
                >
                  确认答案
                </button>
              </>
            )}

            {question.type === "judge" && (
              <>
                <div className="opts judge">
                  <button
                    type="button"
                    className={"opt" + (state.picked === "对" ? " picked" : "")}
                    data-opt="对"
                    onClick={() => onPick("对")}
                  >
                    <span className="letter">√</span>
                    <span className="txt">正确</span>
                  </button>
                  <button
                    type="button"
                    className={"opt" + (state.picked === "错" ? " picked" : "")}
                    data-opt="错"
                    onClick={() => onPick("错")}
                  >
                    <span className="letter">×</span>
                    <span className="txt">错误</span>
                  </button>
                </div>
                <button
                  type="button"
                  className="primary-btn"
                  id="confirmBtn"
                  disabled={!state.picked}
                  onClick={onConfirm}
                >
                  确认答案
                </button>
              </>
            )}

            {question.type !== "choice" && question.type !== "judge" && (
              <button type="button" className="primary-btn" id="showBtn" onClick={onShow}>
                公布答案
              </button>
            )}
          </>
        ) : (
          <>
            <div className={"answer-box" + (reviewType ? "" : state.isCorrect ? " ok" : " no")}>
              <div className="ah">
                {reviewType ? "参考答案" : state.isCorrect ? "✓ 回答正确" : "✕ 回答错误"}
              </div>
              <div className="av">
                <MathText text={question.answer || "（未填写答案）"} />
              </div>
              {question.explain && (
                <div className="ae">
                  解析：<MathText text={question.explain} />
                </div>
              )}
            </div>

            {(question.type === "essay" || question.type === "judge" || question.type === "fill") && (
              <>
                {!state.added ? (
                  <div className="addbox">
                    <span>这道题做对了吗？</span>
                    <button type="button" id="gotRight" onClick={onGotRight}>
                      做对了
                    </button>
                    <button type="button" id="addWrong" className="danger" onClick={onAddWrong}>
                      做错了 · 加入错题
                    </button>
                  </div>
                ) : (
                  <div className="added">✓ 已处理</div>
                )}
              </>
            )}

            {question.type === "choice" && !state.isCorrect && !state.added && (
              <div className="addbox">
                <span>答错了，要加入错题本吗？</span>
                <button type="button" id="noAdd" onClick={onNoAdd}>
                  不加入
                </button>
                <button type="button" id="addWrong" className="danger" onClick={onAddWrong}>
                  加入错题
                </button>
              </div>
            )}

            <div style={{ marginTop: 14 }}>
              <button type="button" className="primary-btn" id="nextBtn" onClick={onNext}>
                {state.idx === total - 1 ? "查看结果" : "下一题 ›"}
              </button>
            </div>
          </>
        )}
      </div>

      {hint && (hint.loading || hint.text || hint.error) && (
        <div className="ai-hint" aria-live="polite">
          <div className="ai-hint-head">
            <span>AI 提示</span>
            <span>仅供参考</span>
          </div>
          {hint.text && (
            <div className="ai-hint-text">
              <MathText text={hint.text} />
            </div>
          )}
          {hint.loading && <div className="hint">{hint.text ? "正在生成新的提示…" : "正在生成提示…"}</div>}
          {hint.error && <div className="ai-message error">{hint.error}</div>}
        </div>
      )}

      <div className="row-actions" style={{ marginTop: 12 }}>
        {aiReady && !state.revealed && (
          <button
            type="button"
            className="ghost-btn"
            id="aiHintBtn"
            disabled={!!hint?.loading}
            onClick={onRequestHint}
          >
            {hint?.loading
              ? "生成提示中…"
              : hint?.text
                ? "换个提示"
                : hint?.error
                  ? "重试提示"
                  : "AI 提示"}
          </button>
        )}
        <button type="button" className="ghost-btn" id="quitBtn" onClick={onQuit}>
          退出小测
        </button>
      </div>
    </>
  );
}
