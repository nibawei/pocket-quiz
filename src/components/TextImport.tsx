import { useState } from "react";

interface TextImportProps {
  onCancel: () => void;
  onParse: (text: string) => void;
}

const placeholder = [
  "1.[选择题] 函数 $f(x)=x^2+1$，则 $f(2)$ 等于多少？",
  "A.$\\frac{1}{2}$  B.$4$  C.$5$  D.$6$",
  "答案：C",
  "解析：$f(2)=2^2+1=5$",
  "",
  "2.[判断题] 1+1=2 是否正确？",
  "答案：对"
].join("\n");

export function TextImport({ onCancel, onParse }: TextImportProps) {
  const [text, setText] = useState("");

  return (
    <>
      <div className="sec-title">
        输入文本 <span>粘贴题目文本或 JSON</span>
      </div>
      <div className="card">
        <div className="hint" style={{ marginBottom: 10 }}>
          格式与 TXT / Markdown 相同：每题之间空一行，可使用选择题、判断题、解答题等题型标签。
          也可粘贴 JSON 对象或数组，系统会自动识别。支持 LaTeX 公式：$...$ 行内、$$...$$ 独立。
        </div>
        <textarea
          id="importText"
          aria-label="题目文本"
          rows={12}
          value={text}
          placeholder={placeholder}
          autoFocus
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      <div className="row-actions" style={{ marginTop: 14 }}>
        <button type="button" className="ghost-btn" id="textCancelBtn" onClick={onCancel}>
          取消
        </button>
        <button type="button" className="primary-btn" id="textParseBtn" onClick={() => onParse(text)}>
          解析文本
        </button>
      </div>
    </>
  );
}
