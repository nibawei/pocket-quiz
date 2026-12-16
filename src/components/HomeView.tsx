import type { Bank, Progress } from "../types";
import { fmtDay } from "../lib/utils";
import { HeroIcon, MoreIcon } from "./Icons";

interface HomeViewProps {
  banks: Bank[];
  progress: Progress | null;
  aiReady: boolean;
  onImport: () => void;
  onTextImport: () => void;
  onAIGenerate: () => void;
  onOpenBank: (id: string) => void;
  onOpenMore: (id: string, anchor: HTMLElement) => void;
  onResume: () => void;
}

export function HomeView({
  banks,
  progress,
  aiReady,
  onImport,
  onTextImport,
  onAIGenerate,
  onOpenBank,
  onOpenMore,
  onResume
}: HomeViewProps) {
  const activeProgress = progress && banks.some((bank) => bank.id === progress.bankId) ? progress : null;

  return (
    <>
      <div className="hero">
        <HeroIcon />
        <div>
          <b>导入题目，随时小测</b>
          <p>选择题自动判分；判断/解答题公布答案，做错可一键收进错题本</p>
        </div>
      </div>

      {activeProgress && (
        <div className="card resume-card">
          <div>
            <b>上次练习未完成</b>
            <div className="hint">
              {activeProgress.name || "我的题库"} · 第 {(activeProgress.idx || 0) + 1} 题
            </div>
          </div>
          <button
            type="button"
            className="primary-btn"
            id="resumeBtn"
            style={{ width: "auto", padding: "0 22px", minHeight: 44 }}
            onClick={onResume}
          >
            继续练习 ›
          </button>
        </div>
      )}

      <div className="card">
        <button type="button" className="primary-btn" id="impBtn" onClick={onImport}>
          ＋ 导入题目
        </button>
        <div className="row-actions" style={{ marginTop: 10 }}>
          <button type="button" className="ghost-btn" id="textImportBtn" onClick={onTextImport}>
            输入文本
          </button>
          {aiReady && (
            <button type="button" className="ghost-btn" id="aiGenerateBtn" onClick={onAIGenerate}>
              AI 生成题目
            </button>
          )}
        </div>
        <div className="hint" style={{ marginTop: 10 }}>
          支持 TXT / Markdown / Word / PDF / JSON · 格式见「格式说明」
        </div>
      </div>

      <div className="sec-title">
        我的题库 <span>{banks.length} 个</span>
      </div>

      {!banks.length ? (
        <div className="empty">还没有题库，点上方「导入题目」或「输入文本」开始</div>
      ) : (
        <div className="bank-list">
          {banks.map((bank) => {
            const questions = bank.questions || [];
            const choiceCount = questions.filter((question) => question.type === "choice").length;
            const bankProgress = activeProgress && activeProgress.bankId === bank.id ? activeProgress : null;
            return (
              <div className="bank" key={bank.id}>
                <button
                  type="button"
                  className="bank-main"
                  data-id={bank.id}
                  onClick={() => onOpenBank(bank.id)}
                >
                  <div className="bank-name">
                    {bank.name}
                    {bankProgress && (
                      <span className="bank-prog">
                        继续 {Math.min(bankProgress.idx + 1, questions.length)}/{questions.length}
                      </span>
                    )}
                  </div>
                  <div className="bank-meta">
                    {questions.length} 题 · 选择 {choiceCount} · {fmtDay(bank.createdAt)}
                  </div>
                </button>
                <button
                  type="button"
                  className="bank-more"
                  data-id={bank.id}
                  aria-label="更多"
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpenMore(bank.id, event.currentTarget);
                  }}
                >
                  <MoreIcon />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
