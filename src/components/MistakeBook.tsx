import { useEffect, useMemo, useState } from "react";
import type { AISettings, Mistake } from "../types";
import { fmtDateTime, fmtDay } from "../lib/utils";
import { MathText } from "./MathText";

interface MistakeBookProps {
  mistakes: Mistake[];
  aiReady: boolean;
  aiSettings: AISettings;
  analyzingMistakeIds: Set<string>;
  taggingMistakeIds: Set<string>;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onClear: () => void;
  onExport: () => void;
  onAnalyzeMistake: (id: string) => void;
  onTagMistake: (id: string) => void;
  onPracticeSelected: (ids: string[]) => void;
}

export function MistakeBook({
  mistakes,
  aiReady,
  analyzingMistakeIds,
  taggingMistakeIds,
  onEdit,
  onDelete,
  onClear,
  onExport,
  onAnalyzeMistake,
  onTagMistake,
  onPracticeSelected
}: MistakeBookProps) {
  const [subjectFilter, setSubjectFilter] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const mistakeIds = useMemo(() => mistakes.map((mistake) => mistake.id).join("|"), [mistakes]);

  useEffect(() => {
    const valid = new Set(mistakes.map((mistake) => mistake.id));
    setSelectedIds((current) => current.filter((id) => valid.has(id)));
  }, [mistakeIds]);

  const subjects = useMemo(
    () => Array.from(new Set(mistakes.map((mistake) => mistake.subject || "未分类"))),
    [mistakes]
  );
  const tags = useMemo(
    () => Array.from(new Set(mistakes.flatMap((mistake) => mistake.tags || []))).sort(),
    [mistakes]
  );
  const filtered = mistakes.filter(
    (mistake) =>
      (!subjectFilter || (mistake.subject || "未分类") === subjectFilter) &&
      (!tagFilter || (mistake.tags || []).includes(tagFilter))
  );
  const selected = new Set(selectedIds);

  function toggleSelected(id: string): void {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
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
        <button
          type="button"
          className="ghost-btn"
          disabled={!mistakes.length}
          onClick={() => setSelecting((current) => !current)}
        >
          {selecting ? "退出选择" : "选择生成练习"}
        </button>
      </div>

      <div className="filter-row">
        <select
          id="subFilter"
          value={subjectFilter}
          onChange={(event) => setSubjectFilter(event.target.value)}
        >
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

      {selecting && (
        <div className="mistake-select-bar">
          <span>已选 {selectedIds.length} 道。切换学科不会取消已选题目。</span>
          <button
            type="button"
            className="ghost-btn"
            onClick={() => setSelectedIds(filtered.map((mistake) => mistake.id))}
          >
            选中当前筛选
          </button>
          <button type="button" className="ghost-btn" onClick={() => setSelectedIds([])}>
            清空已选
          </button>
        </div>
      )}

      <div id="misList">
        {!filtered.length ? (
          <div className="empty">
            {mistakes.length ? "该学科暂无错题" : "错题本是空的，做题做错后会自动汇集到这里"}
          </div>
        ) : (
          filtered.map((mistake) => {
            const analyzing = analyzingMistakeIds.has(mistake.id);
            return (
              <div
                className={"mistake" + (selected.has(mistake.id) ? " selected" : "")}
                data-id={mistake.id}
                key={mistake.id}
              >
                <div className="m-head">
                  {selecting && (
                    <input
                      type="checkbox"
                      checked={selected.has(mistake.id)}
                      aria-label={"选择错题 " + mistake.id}
                      onChange={() => toggleSelected(mistake.id)}
                    />
                  )}
                  <span className="m-code">{mistake.code || mistake.subject}</span>
                  {mistake.mastered && <span className="mastered-tag">已掌握</span>}
                  <span>{fmtDay(mistake.createdAt)}</span>
                </div>
                <code className="mistake-id">{mistake.id}</code>
                <div className="m-tags">
                  {(mistake.tags || []).map((tag) => (
                    <span key={tag}>#{tag}</span>
                  ))}
                  {aiReady && (
                    <button
                      type="button"
                      disabled={taggingMistakeIds.has(mistake.id)}
                      onClick={() => onTagMistake(mistake.id)}
                    >
                      {taggingMistakeIds.has(mistake.id)
                        ? "识别中…"
                        : mistake.tagsSource === "ai"
                          ? "重新识别"
                          : "AI 分类"}
                    </button>
                  )}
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
                {!selecting && (
                  <div className="m-ops">
                    <button type="button" className="edit" onClick={() => onEdit(mistake.id)}>
                      编辑
                    </button>
                    <button type="button" className="del" onClick={() => onDelete(mistake.id)}>
                      删除
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {selecting && (
        <div className="practice-selection-dock">
          <span>
            已选 <b>{selectedIds.length}</b> 道错题
          </span>
          <button
            type="button"
            className="primary-btn"
            disabled={!selectedIds.length}
            onClick={() => onPracticeSelected(selectedIds)}
          >
            用所选错题生成练习
          </button>
        </div>
      )}
    </>
  );
}
