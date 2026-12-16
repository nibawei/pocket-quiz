import { useEffect, useMemo, useRef, useState } from "react";
import type { AISettings, Mistake } from "../types";
import type { AIQuestionResult } from "../lib/ai";
import { generatePractice, getAIErrorMessage } from "../lib/ai";
import { fmtDateTime, fmtDay } from "../lib/utils";
import { MathText } from "./MathText";

interface MistakeBookProps {
  mistakes: Mistake[];
  aiReady: boolean;
  aiSettings: AISettings;
  analyzingMistakeIds: Set<string>;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onClear: () => void;
  onExport: () => void;
  onAnalyzeMistake: (id: string) => void;
  onAIPracticeGenerated: (result: AIQuestionResult) => void;
}

export function MistakeBook({
  mistakes,
  aiReady,
  aiSettings,
  analyzingMistakeIds,
  onEdit,
  onDelete,
  onClear,
  onExport,
  onAnalyzeMistake,
  onAIPracticeGenerated
}: MistakeBookProps) {
  const [subjectFilter, setSubjectFilter] = useState("");
  const [practiceBusy, setPracticeBusy] = useState(false);
  const [practiceError, setPracticeError] = useState("");
  const practiceAbortRef = useRef<AbortController | null>(null);
  const mistakeIds = useMemo(() => mistakes.map((mistake) => mistake.id).join("|"), [mistakes]);

  useEffect(() => {
    setSubjectFilter("");
  }, [mistakeIds]);

  useEffect(() => {
    return () => practiceAbortRef.current?.abort();
  }, []);

  const subjects = useMemo(
    () => Array.from(new Set(mistakes.map((mistake) => mistake.subject || "未分类"))),
    [mistakes]
  );
  const filtered = mistakes.filter(
    (mistake) => !subjectFilter || (mistake.subject || "未分类") === subjectFilter
  );
  const practiceSourceCount = Math.min(filtered.length, 20);

  async function handlePractice(): Promise<void> {
    if (!aiReady || practiceBusy || !filtered.length) return;
    practiceAbortRef.current?.abort();
    const controller = new AbortController();
    practiceAbortRef.current = controller;
    setPracticeBusy(true);
    setPracticeError("");
    try {
      const result = await generatePractice(aiSettings, filtered, controller.signal);
      practiceAbortRef.current = null;
      setPracticeBusy(false);
      onAIPracticeGenerated(result);
    } catch (error) {
      if (!controller.signal.aborted) {
        setPracticeError(getAIErrorMessage(error));
        practiceAbortRef.current = null;
        setPracticeBusy(false);
      }
    }
  }

  return (
    <>
      <div className="stat-row">
        <div className="stat">
          <b>{mistakes.length}</b>
          <span>错题总数</span>
        </div>
        <div className="stat">
          <b>{subjects.length}</b>
          <span>学科数</span>
        </div>
        <div className="stat">
          <b>{mistakes.filter((mistake) => mistake.mastered).length}</b>
          <span>已掌握</span>
        </div>
      </div>

      <div className="row-actions" style={{ marginBottom: 14 }}>
        <button type="button" className="ghost-btn" id="clearMis" onClick={onClear}>
          清空错题
        </button>
        <button type="button" className="primary-btn" id="exportBtn" onClick={onExport}>
          导出给手机APP
        </button>
      </div>

      <div className="filter-row">
        <select
          id="subFilter"
          value={subjectFilter}
          disabled={practiceBusy}
          onChange={(event) => {
            setPracticeError("");
            setSubjectFilter(event.target.value);
          }}
        >
          <option value="">全部学科</option>
          {subjects.map((subject) => (
            <option key={subject} value={subject}>
              {subject}
            </option>
          ))}
        </select>
        {aiReady && (
          <button
            type="button"
            className="ghost-btn ai-practice-btn"
            id="aiPracticeBtn"
            disabled={practiceBusy || !filtered.length}
            onClick={() => void handlePractice()}
          >
            {practiceBusy ? "生成中…" : "AI 针对练习"}
          </button>
        )}
      </div>

      {aiReady && (
        <div className="hint ai-practice-hint">
          {filtered.length > 20
            ? "当前筛选共 " + filtered.length + " 道错题，使用最近更新的 20 道生成 5 道新题"
            : "基于当前筛选的 " + practiceSourceCount + " 道错题生成 5 道新题"}
        </div>
      )}
      {practiceError && <div className="ai-message error">{practiceError}</div>}

      <div id="misList">
        {!filtered.length ? (
          <div className="empty">
            {mistakes.length ? "该学科暂无错题" : "错题本是空的，做题做错后会自动汇集到这里"}
          </div>
        ) : (
          filtered.map((mistake) => {
            const analyzing = analyzingMistakeIds.has(mistake.id);
            return (
              <div className="mistake" data-id={mistake.id} key={mistake.id}>
                <div className="m-head">
                  <span className="m-code">{mistake.code || mistake.subject}</span>
                  <span>{fmtDay(mistake.createdAt)}</span>
                </div>
                <div className="m-stem">
                  <MathText text={mistake.ocrText} />
                </div>
                {mistake.note && (
                  <div className="m-note">
                    <MathText text={mistake.note} />
                  </div>
                )}
                {aiReady && (
                  <div className="m-ai">
                    <div className="m-ai-head">
                      <span>AI 解析</span>
                      {analyzing ? (
                        <span className="m-ai-status">解析中…</span>
                      ) : (
                        <button
                          type="button"
                          className="m-ai-btn"
                          onClick={() => onAnalyzeMistake(mistake.id)}
                        >
                          {mistake.aiAnalysis ? "重新解析" : "AI 解析"}
                        </button>
                      )}
                    </div>
                    {mistake.aiAnalysis && (
                      <div className="m-ai-body">
                        <MathText text={mistake.aiAnalysis} />
                      </div>
                    )}
                    {mistake.aiAnalysis && mistake.aiAnalysisAt && (
                      <div className="m-ai-time">AI 生成于 {fmtDateTime(mistake.aiAnalysisAt)}</div>
                    )}
                  </div>
                )}
                <div className="m-ops">
                  <button type="button" className="edit" onClick={() => onEdit(mistake.id)}>
                    编辑
                  </button>
                  <button type="button" className="del" onClick={() => onDelete(mistake.id)}>
                    删除
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </>
  );
}
