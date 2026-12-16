import type { QuizState } from "../types";

interface QuizViewProps {
  state: QuizState;
  onPick: (option: string) => void;
  onConfirm: () => void;
  onShow: () => void;
  onAddWrong: () => void;
  onGotRight: () => void;
  onNoAdd: () => void;
  onNext: () => void;
  onQuit: () => void;
}

export function QuizView({
  state,
  onPick,
  onConfirm,
  onShow,
  onAddWrong,
  onGotRight,
  onNoAdd,
  onNext,
  onQuit
}: QuizViewProps) {
  const question = state.list[state.idx];
  const total = state.list.length;
  const typeLabel =
    question.type === "choice" ? "选择题" : question.type === "judge" ? "判断题" : "解答题";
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
        <div className="qz-stem">{question.stem}</div>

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
                          {String(option).replace(/^[A-Da-d][\.、\)）]\s*/, "")}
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
              <div className="av">{question.answer || "（未填写答案）"}</div>
              {question.explain && <div className="ae">解析：{question.explain}</div>}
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

      <div style={{ marginTop: 12 }}>
        <button type="button" className="ghost-btn" id="quitBtn" onClick={onQuit}>
          退出小测
        </button>
      </div>
    </>
  );
}
