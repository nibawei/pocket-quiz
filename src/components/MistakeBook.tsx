import { useEffect, useMemo, useState } from "react";
import type { Mistake } from "../types";
import { fmtDay } from "../lib/utils";

interface MistakeBookProps {
  mistakes: Mistake[];
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onClear: () => void;
  onExport: () => void;
}

export function MistakeBook({ mistakes, onEdit, onDelete, onClear, onExport }: MistakeBookProps) {
  const [subjectFilter, setSubjectFilter] = useState("");

  useEffect(() => {
    setSubjectFilter("");
  }, [mistakes]);

  const subjects = useMemo(
    () => Array.from(new Set(mistakes.map((mistake) => mistake.subject || "未分类"))),
    [mistakes]
  );
  const filtered = mistakes.filter(
    (mistake) => !subjectFilter || (mistake.subject || "未分类") === subjectFilter
  );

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
        <select id="subFilter" value={subjectFilter} onChange={(event) => setSubjectFilter(event.target.value)}>
          <option value="">全部学科</option>
          {subjects.map((subject) => (
            <option key={subject} value={subject}>
              {subject}
            </option>
          ))}
        </select>
      </div>

      <div id="misList">
        {!filtered.length ? (
          <div className="empty">
            {mistakes.length ? "该学科暂无错题" : "错题本是空的，做题做错后会自动汇集到这里"}
          </div>
        ) : (
          filtered.map((mistake) => (
            <div className="mistake" data-id={mistake.id} key={mistake.id}>
              <div className="m-head">
                <span className="m-code">{mistake.code || mistake.subject}</span>
                <span>{fmtDay(mistake.createdAt)}</span>
              </div>
              <div className="m-stem">{mistake.ocrText}</div>
              {mistake.note && <div className="m-note">{mistake.note}</div>}
              <div className="m-ops">
                <button type="button" className="edit" onClick={() => onEdit(mistake.id)}>
                  编辑
                </button>
                <button type="button" className="del" onClick={() => onDelete(mistake.id)}>
                  删除
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </>
  );
}
