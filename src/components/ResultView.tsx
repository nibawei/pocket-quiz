import type { QuizState } from "../types";

interface ResultViewProps {
  state: QuizState;
  onHome: () => void;
  onAgain: () => void;
}

export function ResultView({ state, onHome, onAgain }: ResultViewProps) {
  const total = state.list.length;
  const rate = total ? Math.round((state.correct / total) * 100) : 0;

  return (
    <div className="card">
      <div className="result">
        <div className="score">
          {rate}
          <small>%</small>
        </div>
        <div className="lbl">
          正确率 · {state.correct}/{total} · 已加入错题
        </div>
        <div className="row-actions">
          <button type="button" className="ghost-btn" id="rHome" onClick={onHome}>
            返回题库
          </button>
          <button type="button" className="primary-btn" id="rAgain" onClick={onAgain}>
            再测一次
          </button>
        </div>
      </div>
    </div>
  );
}
