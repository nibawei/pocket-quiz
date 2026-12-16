import type { Question, QuestionType } from "../types";

export function normalizeQ(o: unknown): Question | null {
  if (!o || typeof o !== "object" || !(o as { stem?: unknown }).stem) return null;
  const item = o as {
    type?: unknown;
    stem: unknown;
    options?: unknown;
    answer?: unknown;
    explain?: unknown;
    note?: unknown;
  };
  const typeText = String(item.type || "").toLowerCase();
  let type: QuestionType = "essay";
  if (typeText.indexOf("choice") >= 0 || typeText.indexOf("select") >= 0 || typeText === "单选") {
    type = "choice";
  } else if (typeText.indexOf("judge") >= 0 || typeText.indexOf("bool") >= 0 || typeText === "判断") {
    type = "judge";
  }
  const options = Array.isArray(item.options) ? (item.options.slice(0, 4) as string[]) : [];
  return {
    type,
    stem: String(item.stem).trim(),
    options,
    answer: String(item.answer || "").trim(),
    explain: String(item.explain || item.note || "").trim()
  };
}

export function looksLikeJsonImport(text: string): boolean {
  if (text.startsWith("{")) {
    const rest = text.slice(1).trimStart();
    return rest.startsWith('"') || rest.startsWith("}");
  }
  if (text.startsWith("[")) {
    const rest = text.slice(1).trimStart();
    return rest.startsWith("{") || rest.startsWith("[") || rest.startsWith('"') || rest.startsWith("]");
  }
  return false;
}

export interface JsonQuestionImportResult {
  title: string;
  questions: Question[];
}

export function parseJsonQuestions(text: string, fallbackTitle: string): JsonQuestionImportResult {
  const obj = JSON.parse(text);
  const items = Array.isArray(obj) ? obj : obj.questions || [];
  if (!Array.isArray(items)) throw new TypeError("questions 必须是数组");
  const rawTitle = !Array.isArray(obj) && obj.title ? String(obj.title).trim() : "";
  const questions = items
    .map((item: unknown) => normalizeQ(item))
    .filter((item: Question | null): item is Question => Boolean(item));
  return {
    title: rawTitle || fallbackTitle,
    questions
  };
}

export function parseText(text: string): Question[] {
  const raw = String(text).replace(/\r\n?/g, "\n").split("\n");
  const blocks: string[][] = [];
  let current: string[] = [];

  raw.forEach((line) => {
    if (!line.trim()) {
      if (current.length) {
        blocks.push(current);
        current = [];
      }
      return;
    }
    current.push(line);
  });
  if (current.length) blocks.push(current);

  const out: Question[] = [];
  blocks.forEach((lines) => {
    let type: QuestionType | null = null;
    const stemLines: string[] = [];
    let options: string[] = [];
    let answer = "";
    let explain = "";

    const tagRe =
      /^[\[【]?\s*(选择题|单选题|单项选择题|判断题|判断|是非题|解答题|解答|简答题|简答|填空题|填空|计算题)\s*[\]】]?\s*/;

    lines.forEach((line) => {
      let s = line.trim();
      const tm = s.match(tagRe);
      if (tm) {
        const tag = tm[1];
        if (/选择|单选/.test(tag)) type = "choice";
        else if (/判断|是非/.test(tag)) type = "judge";
        else if (/填空/.test(tag)) type = "fill";
        else type = "essay";
        s = s.slice(tm[0].length).trim();
        const numbered = s.match(/^(?:第\s*)?\d{1,3}\s*[\.、\)）:：]\s*(.*)$/);
        if (numbered) s = (numbered[1] || "").trim();
        if (s) stemLines.push(s);
        return;
      }

      const numbered = s.match(/^(?:第\s*)?\d{1,3}\s*[\.、\)）:：]\s*(.*)$/);
      if (numbered && !answer) {
        let rest = (numbered[1] || "").trim();
        const typed = rest.match(/^[\[【]\s*(选择题|单选题|判断题|判断|解答题|解答|填空题|填空)\s*[\]】]\s*(.*)$/);
        if (typed) {
          const tag = typed[1];
          if (/选择|单选/.test(tag)) type = "choice";
          else if (/判断|是非/.test(tag)) type = "judge";
          else if (/填空/.test(tag)) type = "fill";
          else type = "essay";
          rest = (typed[2] || "").trim();
        }
        if (rest) stemLines.push(rest);
        return;
      }

      const answerMatch = s.match(/^(?:参考)?答案\s*[:：]?\s*(.*)$/);
      if (answerMatch) {
        answer = answerMatch[1].trim();
        return;
      }

      const explainMatch = s.match(/^(?:解析|解答|详解|说明)\s*[:：]\s*(.*)$/);
      if (explainMatch) {
        explain = explainMatch[1].trim();
        return;
      }

      const parts = s
        .split(/(?=(?:^|[A-D])[\.、\)）]\s*)/)
        .map((x) => x.trim())
        .filter(Boolean);
      let hit = false;
      parts.forEach((part) => {
        const optionMatch = part.match(/^([A-Da-d])[\.、\)）]\s*(.*)$/);
        if (optionMatch) {
          options.push(optionMatch[1].toUpperCase() + ". " + optionMatch[2].trim());
          hit = true;
        }
      });
      if (hit) return;
      if (/^[A-Da-d]$/.test(s)) {
        options.push(s.toUpperCase() + ". ");
        return;
      }
      stemLines.push(s);
    });

    const stem = stemLines.join("\n").trim();
    if (!stem && !options.length) return;
    if (!type) {
      if (options.length >= 2) type = "choice";
      else if (/^(对|错|正确|错误|是|否|√|×|T|F|true|false|yes|no)$/i.test(answer)) type = "judge";
      else type = "essay";
    }
    options = options.filter((v, i, a) => a.indexOf(v) === i).slice(0, 4);
    out.push({ type, stem, options, answer, explain });
  });

  return out;
}
