import { useEffect, useRef, useState } from "react";
import type { AISettings } from "../types";
import type { AIDifficulty, AIGeneratedQuestionType, AIQuestionResult } from "../lib/ai";
import {
  generateQuestions,
  getAIErrorMessage,
  MAX_GENERATED_QUESTIONS,
  MIN_GENERATED_QUESTIONS
} from "../lib/ai";

interface AIGenerateViewProps {
  settings: AISettings;
  onCancel: () => void;
  onGenerated: (result: AIQuestionResult) => void;
}

const typeOptions: Array<{ value: AIGeneratedQuestionType; label: string }> = [
  { value: "choice", label: "选择题" },
  { value: "judge", label: "判断题" },
  { value: "essay", label: "解答题" },
  { value: "fill", label: "填空题" }
];

export function AIGenerateView({ settings, onCancel, onGenerated }: AIGenerateViewProps) {
  const [subject, setSubject] = useState("");
  const [topic, setTopic] = useState("");
  const [count, setCount] = useState("5");
  const [types, setTypes] = useState<Record<AIGeneratedQuestionType, boolean>>({
    choice: true,
    judge: true,
    essay: true,
    fill: false
  });
  const [difficulty, setDifficulty] = useState<AIDifficulty>("medium");
  const [instructions, setInstructions] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  function validate(): number | null {
    if (!topic.trim()) {
      setError("请填写主题或知识点");
      return null;
    }
    const parsedCount = Number(count);
    if (
      !Number.isInteger(parsedCount) ||
      parsedCount < MIN_GENERATED_QUESTIONS ||
      parsedCount > MAX_GENERATED_QUESTIONS
    ) {
      setError(`题量必须是 ${MIN_GENERATED_QUESTIONS}–${MAX_GENERATED_QUESTIONS} 的整数`);
      return null;
    }
    if (!typeOptions.some((option) => types[option.value])) {
      setError("请至少选择一种题型");
      return null;
    }
    return parsedCount;
  }

  async function handleGenerate(): Promise<void> {
    if (busy) return;
    setError("");
    const parsedCount = validate();
    if (parsedCount === null) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    try {
      const result = await generateQuestions(
        settings,
        {
          subject: subject.trim(),
          topic: topic.trim(),
          count: parsedCount,
          types: typeOptions.filter((option) => types[option.value]).map((option) => option.value),
          difficulty,
          instructions
        },
        controller.signal
      );
      if (!controller.signal.aborted) onGenerated(result);
    } catch (requestError) {
      if (!controller.signal.aborted) setError(getAIErrorMessage(requestError));
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setBusy(false);
    }
  }

  return (
    <>
      <div className="sec-title">
        AI 生成题目 <span>生成后进入导入校对</span>
      </div>

      <div className="card">
        <div className="hint" style={{ marginBottom: 12 }}>
          当前模型：{settings.model}。生成内容会先展示在校对页，不会直接写入题库。
        </div>

        <label className="field">
          <span>学科（可选）</span>
          <input
            id="aiSubject"
            type="text"
            value={subject}
            maxLength={100}
            placeholder="例如：高等数学、机械制图"
            onChange={(event) => setSubject(event.target.value)}
          />
        </label>

        <label className="field">
          <span>知识点 / 出题范围</span>
          <input
            id="aiTopic"
            type="text"
            value={topic}
            maxLength={200}
            placeholder="例如：二次函数图像与性质"
            autoFocus
            onChange={(event) => setTopic(event.target.value)}
          />
        </label>

        <label className="field">
          <span>题量（{MIN_GENERATED_QUESTIONS}–{MAX_GENERATED_QUESTIONS}）</span>
          <input
            id="aiCount"
            type="number"
            min={MIN_GENERATED_QUESTIONS}
            max={MAX_GENERATED_QUESTIONS}
            step={1}
            value={count}
            onChange={(event) => setCount(event.target.value)}
          />
        </label>

        <div className="field">
          <span>题型</span>
          <div className="ai-types">
            {typeOptions.map((option) => (
              <label className="ai-type" key={option.value}>
                <input
                  id={"aiType-" + option.value}
                  type="checkbox"
                  checked={types[option.value]}
                  onChange={(event) =>
                    setTypes((current) => ({ ...current, [option.value]: event.target.checked }))
                  }
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
        </div>

        <label className="field">
          <span>难度</span>
          <select id="aiDifficulty" value={difficulty} onChange={(event) => setDifficulty(event.target.value as AIDifficulty)}>
            <option value="easy">简单</option>
            <option value="medium">中等</option>
            <option value="hard">困难</option>
            <option value="exam">期末/考研难度</option>
          </select>
        </label>

        <label className="field">
          <span>补充要求（可选）</span>
          <textarea
            id="aiInstructions"
            rows={3}
            maxLength={500}
            value={instructions}
            placeholder="例如：侧重基础概念，解析简洁一些"
            onChange={(event) => setInstructions(event.target.value)}
          />
        </label>

        {error && <div className="ai-message error">{error}</div>}
      </div>

      <div className="row-actions">
        <button type="button" className="ghost-btn" id="aiGenerateCancel" onClick={onCancel}>
          取消
        </button>
        <button
          type="button"
          className="primary-btn"
          id="aiGenerateSubmit"
          disabled={busy}
          onClick={() => void handleGenerate()}
        >
          {busy ? "生成中…" : "生成题目"}
        </button>
      </div>
    </>
  );
}
