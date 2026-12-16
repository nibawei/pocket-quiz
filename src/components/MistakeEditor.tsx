import { useState } from "react";
import type { Mistake } from "../types";

interface MistakeEditorProps {
  mistake: Mistake;
  onCancel: () => void;
  onSave: (stem: string, note: string) => void;
}

export function MistakeEditor({ mistake, onCancel, onSave }: MistakeEditorProps) {
  const [stem, setStem] = useState(mistake.ocrText);
  const [note, setNote] = useState(mistake.note || "");

  return (
    <div className="card">
      <div className="hint" style={{ marginBottom: 10 }}>
        编辑错题（题干 / 答案；支持 LaTeX 公式）
      </div>
      <div className="hint">题干</div>
      <textarea id="edStem" rows={5} value={stem} onChange={(event) => setStem(event.target.value)} />
      <div className="hint" style={{ marginTop: 10 }}>
        答案与解析
      </div>
      <textarea id="edNote" rows={3} value={note} onChange={(event) => setNote(event.target.value)} />
      <div className="row-actions" style={{ marginTop: 14 }}>
        <button type="button" className="ghost-btn" id="edCancel" onClick={onCancel}>
          取消
        </button>
        <button
          type="button"
          className="primary-btn"
          id="edSave"
          onClick={() => onSave(stem.trim(), note.trim())}
        >
          保存
        </button>
      </div>
    </div>
  );
}
