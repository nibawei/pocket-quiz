import { Fragment, useState } from "react";
import type { ImportDraft } from "../types";
import { MathText } from "./MathText";

interface ImportReviewProps {
  draft: ImportDraft;
  onCancel: () => void;
  onSave: (name: string) => void;
}

export function ImportReview({ draft, onCancel, onSave }: ImportReviewProps) {
  const [name, setName] = useState(draft.title || "我的题库");

  return (
    <>
      <div className="sec-title">
        导入校对 <span>识别到 {draft.questions.length} 题</span>
      </div>
      <div className="card">
        <div className="hint" style={{ marginBottom: 10 }}>
          确认无误后保存为题库，即可开始小测。
        </div>
        <input id="impName" type="text" value={name} onChange={(event) => setName(event.target.value)} />
      </div>
      <div className="pv-list">
        {draft.questions.map((question, index) => {
          const typeLabel =
            question.type === "choice"
              ? "选择题"
              : question.type === "judge"
                ? "判断题"
                : question.type === "fill"
                  ? "填空题"
                  : "解答题";
          return (
            <div className="pv-card" key={index}>
              <div className="pv-head">
                <span>第 {index + 1} 题</span>
                <span className="pv-tag">{typeLabel}</span>
              </div>
              <div className="pv-stem">
                <MathText text={question.stem} />
              </div>
              {question.options.length > 0 && (
                <div className="pv-opts">
                  {question.options.map((option, optionIndex) => (
                    <Fragment key={optionIndex}>
                      {optionIndex > 0 ? "　" : null}
                      <MathText text={String(option)} />
                    </Fragment>
                  ))}
                </div>
              )}
              <div className="pv-ans">
                答案：{question.answer ? <MathText text={question.answer} /> : "（空）"}
              </div>
              {question.explain && (
                <div className="hint">
                  解析：<MathText text={question.explain} />
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="row-actions" style={{ marginTop: 14 }}>
        <button type="button" className="ghost-btn" id="impCancel" onClick={onCancel}>
          取消
        </button>
        <button
          type="button"
          className="primary-btn"
          id="impSave"
          onClick={() => onSave((name || "").trim() || "我的题库")}
        >
          保存题库
        </button>
      </div>
    </>
  );
}
