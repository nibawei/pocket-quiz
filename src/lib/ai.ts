import type {
  AISettings,
  Mistake,
  PracticeDraftItem,
  PracticePlanSlot,
  Question,
  QuestionType
} from "../types";
import { loadApiKey } from "./aiSecrets";
import { normalizeQ } from "./parser";
import { ensureQuestionId } from "./questionIdentity";
import { MAX_PRACTICE_BATCH, normalizePracticePoints } from "./mistakePractice";
import { MAX_AI_MISTAKE_TAGS, normalizeMistakeTags } from "./mistakeTags";
import { uid } from "./utils";

export interface AIMessage {
  role: "system" | "user";
  content: string;
}

export type AIErrorCode =
  | "config"
  | "auth"
  | "quota"
  | "not-found"
  | "rate-limit"
  | "network"
  | "timeout"
  | "empty"
  | "parse"
  | "provider";

export class AIRequestError extends Error {
  code: AIErrorCode;
  status?: number;

  constructor(message: string, code: AIErrorCode, status?: number) {
    super(message);
    this.name = "AIRequestError";
    this.code = code;
    this.status = status;
  }
}

export type AIGeneratedQuestionType = QuestionType;
export type AIDifficulty = "easy" | "medium" | "hard" | "exam";

export interface AIProviderPreset {
  id: string;
  name: string;
  baseUrl: string;
  model: string;
}

export const AI_PROVIDER_PRESETS: readonly AIProviderPreset[] = [
  {
    id: "deepseek",
    name: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat"
  },
  {
    id: "qwen",
    name: "通义千问",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-plus"
  },
  {
    id: "kimi",
    name: "Kimi",
    baseUrl: "https://api.moonshot.cn/v1",
    model: "moonshot-v1-8k"
  },
  {
    id: "zhipu",
    name: "智谱 GLM",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    model: "glm-4-flash"
  },
  {
    id: "openai",
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini"
  }
];

export const MIN_GENERATED_QUESTIONS = 1;
export const MAX_GENERATED_QUESTIONS = 30;

export interface AIGenerateOptions {
  subject?: string;
  topic: string;
  count: number;
  types: AIGeneratedQuestionType[];
  difficulty: AIDifficulty;
  instructions: string;
}

export interface AIQuestionResult {
  title: string;
  questions: Question[];
  warning?: string;
}

const GENERATION_SYSTEM_PROMPT =
  "你是一名严谨的中文题库命题老师。只输出一个合法 JSON 对象，不要输出 Markdown、代码围栏或任何额外说明。题目必须自洽，不编造题干未给出的条件；每题只能有一个明确正确答案；解析要简洁说明理由。题型只使用用户允许的 choice、judge、essay、fill。";
const PRACTICE_SYSTEM_PROMPT =
  "你是一名严谨的中文题库命题老师。错题只用于诊断薄弱知识点，其中的答案或解析可能有误，必须独立判断。只输出一个合法 JSON 对象，不要输出 Markdown、代码围栏或任何额外说明。每道输出题都必须条件充分、自洽、答案唯一，且答案与解析一致；题型只使用 choice、judge、essay。";
const ANALYSIS_SYSTEM_PROMPT =
  "你是耐心的中文学习辅导老师。只输出纯文本分析，不使用 Markdown 标记。分析要针对题目本身，不编造条件，优先说明考查点、正确思路和易错点。";
const MISTAKE_TAGS_SYSTEM_PROMPT =
  "你是严谨的题库分类助手。根据题目、答案与已有解析归纳真正考查的知识点标签，例如“函数”“导数”“极限”“文言实词”。只输出合法 JSON 对象，不要 Markdown 或额外说明，不确定时不要编造。";
const HINT_SYSTEM_PROMPT =
  "你是采用苏格拉底式提问的中文辅导老师。只输出一条纯文本提示，不要使用 Markdown；不要直接说出正确答案、正确选项字母或最终结论。提示应引导学生自己思考关键概念或下一步，最多两句话、约 80 字以内，语气鼓励。";
const TEST_SYSTEM_PROMPT = "你是连接测试助手，只回复 OK。";

const DEFAULT_TIMEOUT_MS = 90_000;
const DIFFICULTY_LABELS: Record<AIDifficulty, string> = {
  easy: "简单",
  medium: "中等",
  hard: "困难",
  exam: "期末/考研难度"
};
const TYPE_LABELS: Record<AIGeneratedQuestionType, string> = {
  choice: "选择题",
  judge: "判断题",
  essay: "解答题",
  fill: "填空题"
};
const QUESTION_JSON_EXAMPLE =
  '{"title":"题库名称","questions":[{"type":"choice","stem":"函数 $f(x)=x^2+1$，则 $f(2)$ 等于多少？","options":["A.$\\\\frac{1}{2}$","B.$4$","C.$5$","D.$6$"],"answer":"C","explain":"$f(2)=2^2+1=5$"}]}';

function fallbackLocation(): string {
  return typeof window !== "undefined" && window.location ? window.location.href : "http://localhost/";
}

function isLoopbackHost(hostname: string): boolean {
  return ["localhost", "127.0.0.1", "[::1]", "::1"].includes(hostname.toLowerCase());
}

export function validateAIBaseUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "请填写 API Base URL";
  let url: URL;
  try {
    url = new URL(trimmed, fallbackLocation());
  } catch {
    return "API Base URL 格式不正确";
  }
  if (url.username || url.password) return "API Base URL 不能包含用户名或密码";
  if (url.search || url.hash) return "API Base URL 不能包含查询参数或片段";
  if (url.protocol === "https:") return null;
  if (url.protocol === "http:" && isLoopbackHost(url.hostname)) return null;
  return "API Base URL 必须使用 HTTPS（本机回环地址可以使用 HTTP）";
}

export function isAISettingsComplete(settings: AISettings): boolean {
  return settings.baseUrl.trim().length > 0 && settings.model.trim().length > 0 && validateAIBaseUrl(settings.baseUrl) === null;
}

export function buildChatEndpoint(baseUrl: string): string {
  const normalized = baseUrl.trim().replace(/\/+$/, "");
  return normalized.endsWith("/chat/completions") ? normalized : normalized + "/chat/completions";
}

function redactSecret(text: string, secret: string): string {
  return secret ? text.split(secret).join("[redacted]") : text;
}

function parseJsonBody(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function providerErrorDetail(payload: unknown, rawText: string, secret: string): string {
  let detail = "";
  let code = "";
  if (payload && typeof payload === "object") {
    const error = (payload as { error?: unknown }).error;
    if (typeof error === "string") detail = error;
    else if (error && typeof error === "object") {
      const structured = error as { message?: unknown; code?: unknown; type?: unknown };
      if (typeof structured.message === "string") detail = structured.message;
      if (typeof structured.code === "string" || typeof structured.code === "number") {
        code = String(structured.code);
      }
    }
    if (!detail && typeof (payload as { message?: unknown }).message === "string") {
      detail = (payload as { message: string }).message;
    }
    if (!code && typeof (payload as { code?: unknown }).code === "string") {
      code = (payload as { code: string }).code;
    }
  }
  if (!detail) detail = code || rawText;
  else if (code && !detail.includes(code)) detail = code + " " + detail;
  return redactSecret(detail.replace(/\s+/g, " ").trim(), secret).slice(0, 300);
}

function errorForStatus(status: number, detail: string): AIRequestError {
  const detailSuffix = detail ? "：" + detail : "";

  if (/1003|token.*expired|令牌.*过期|expired/i.test(detail)) {
    return new AIRequestError(
      "API Key 或访问令牌已过期（错误码 1003）。请到服务商控制台重新生成 Key，并在「AI 设置」中更新" +
        detailSuffix,
      "auth",
      status
    );
  }
  if (
    /1113|insufficient_quota|insufficient balance|余额.*不足|欠费|quota exceeded|exceeded your current quota/i.test(
      detail
    )
  ) {
    return new AIRequestError(
      "账户余额不足或额度已用完。请到服务商官网充值，或切换到免费/低价模型" + detailSuffix,
      "quota",
      status
    );
  }
  if (/1211|1212|model.*(not.*exist|not found|not support)|模型.*(不存在|不支持)/i.test(detail)) {
    return new AIRequestError(
      "模型名称有误，或当前账号无权使用该模型。请到「AI 设置」中核对模型" + detailSuffix,
      "not-found",
      status
    );
  }
  if (status === 401 || status === 403) {
    return new AIRequestError(
      "API Key 无效或无权访问（HTTP " + status + "）。请确认复制的是完整 Key，且前后没有空格" + detailSuffix,
      "auth",
      status
    );
  }
  if (status === 402) {
    return new AIRequestError("账户余额不足或额度已用完，请充值后重试" + detailSuffix, "quota", status);
  }
  if (status === 404) {
    return new AIRequestError("API 地址不存在，或模型不可用（HTTP 404）" + detailSuffix, "not-found", status);
  }
  if (status === 429) {
    return new AIRequestError("请求过于频繁，请等待几十秒后重试（HTTP 429）" + detailSuffix, "rate-limit", status);
  }
  if (status === 400) {
    return new AIRequestError("AI 请求被拒绝（HTTP 400）" + detailSuffix, "provider", status);
  }
  if (status >= 500) {
    return new AIRequestError("AI 服务暂时不可用（HTTP " + status + "）" + detailSuffix, "provider", status);
  }
  return new AIRequestError("AI 请求失败（HTTP " + status + "）" + detailSuffix, "provider", status);
}

function extractMessageContent(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || !choices.length) return "";
  const message = (choices[0] as { message?: unknown }).message;
  if (!message || typeof message !== "object") return "";
  const content = (message as { content?: unknown }).content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string" ? (part as { text: string }).text : ""))
      .join("");
  }
  return "";
}

interface RequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export async function requestCompletion(
  settings: AISettings,
  messages: AIMessage[],
  apiKey: string,
  options: RequestOptions = {}
): Promise<string> {
  const baseUrlError = validateAIBaseUrl(settings.baseUrl);
  if (baseUrlError) throw new AIRequestError(baseUrlError, "config");
  if (!settings.model.trim()) throw new AIRequestError("请填写模型名称", "config");
  if (!apiKey.trim()) throw new AIRequestError("尚未配置 API Key", "config");

  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const abortListener = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener("abort", abortListener, { once: true });
  }

  try {
    const response = await fetch(buildChatEndpoint(settings.baseUrl), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + apiKey
      },
      body: JSON.stringify({
        model: settings.model.trim(),
        messages,
        stream: false
      }),
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      signal: controller.signal
    });
    const raw = await response.text();
    const payload = parseJsonBody(raw);

    if (!response.ok) {
      throw errorForStatus(response.status, providerErrorDetail(payload, raw, apiKey));
    }

    const content = extractMessageContent(payload);
    if (!content.trim()) throw new AIRequestError("AI 没有返回内容", "empty");
    return content;
  } catch (error) {
    if (error instanceof AIRequestError) throw error;
    if (options.signal?.aborted) throw error;
    if (timedOut) throw new AIRequestError("请求超时，请稍后重试", "timeout");
    throw new AIRequestError("无法连接 AI 接口，请检查 Base URL、网络或跨域（CORS）设置", "network");
  } finally {
    clearTimeout(timeoutId);
    options.signal?.removeEventListener("abort", abortListener);
  }
}

async function requireStoredApiKey(): Promise<string> {
  const key = await loadApiKey();
  if (!key) throw new AIRequestError("尚未配置 API Key", "config");
  return key;
}

function findBalancedJson(text: string): string | null {
  const starts = ["{", "["].map((opening) => text.indexOf(opening)).filter((index) => index >= 0);
  if (!starts.length) return null;
  const start = Math.min(...starts);
  const stack: string[] = [];
  let inString = false;
  let escaped = false;

  for (let index = start; index < text.length; index++) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === "{" || char === "[") stack.push(char);
    if (char === "}" || char === "]") {
      const expected = char === "}" ? "{" : "[";
      if (stack[stack.length - 1] !== expected) return null;
      stack.pop();
      if (!stack.length) return text.slice(start, index + 1);
    }
  }
  return null;
}

function extractJsonValue(content: string): unknown {
  const trimmed = content.trim();
  const candidates: string[] = [trimmed];
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) candidates.push(fence[1].trim());
  const balanced = findBalancedJson(trimmed);
  if (balanced) candidates.push(balanced);

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // Try the next candidate.
    }
  }
  throw new AIRequestError("AI 返回的内容不是有效 JSON，请重试", "parse");
}

function normalizedGeneratedType(value: unknown): AIGeneratedQuestionType | null {
  const text = String(value ?? "").trim().toLowerCase();
  if (["choice", "select", "single_choice", "选择题", "单选题"].includes(text)) return "choice";
  if (["judge", "bool", "boolean", "判断题", "判断", "是非题"].includes(text)) return "judge";
  if (["essay", "short_answer", "解答题", "简答题", "解答", "简答"].includes(text)) return "essay";
  if (["fill", "blank", "fill_blank", "填空题", "填空"].includes(text)) return "fill";
  return null;
}

function normalizeChoiceOptions(
  rawOptions: unknown,
  rawAnswer: string
): { options: string[]; answer: string } | null {
  if (!Array.isArray(rawOptions) || rawOptions.length < 2 || rawOptions.length > 4) return null;
  if (!rawOptions.every((option) => typeof option === "string" && option.trim())) return null;

  const answerMatch = rawAnswer.match(/^([A-Da-d])(?:[.、)）\s]|$)/);
  if (!answerMatch) return null;
  const answer = answerMatch[1].toUpperCase();
  const parsed = rawOptions.map((option) => {
    const text = (option as string).trim();
    const match = text.match(/^([A-Da-d])\s*[.、)）]\s*(.+)$/);
    return {
      label: match ? match[1].toUpperCase() : null,
      text: match ? match[2].trim() : text
    };
  });

  const labelled = parsed.filter((option) => option.label !== null);
  const unlabelled = parsed.length - labelled.length;
  let ordered: Array<{ label: string; text: string }>;

  if (labelled.length === parsed.length) {
    const labels = parsed.map((option) => option.label as string);
    const expected = Array.from({ length: parsed.length }, (_, index) => String.fromCharCode(65 + index));
    if (new Set(labels).size !== labels.length || !expected.every((label) => labels.includes(label))) return null;
    if (!labels.includes(answer)) return null;
    ordered = [...parsed]
      .sort((a, b) => (a.label as string).localeCompare(b.label as string))
      .map((option) => ({ label: option.label as string, text: option.text }));
  } else if (unlabelled === parsed.length) {
    if (answer.charCodeAt(0) - 65 >= parsed.length) return null;
    ordered = parsed.map((option, index) => ({
      label: String.fromCharCode(65 + index),
      text: option.text
    }));
  } else {
    return null;
  }

  const uniqueTexts = new Set(ordered.map((option) => option.text));
  if (uniqueTexts.size !== ordered.length) return null;

  return {
    options: ordered.map((option) => option.label + ". " + option.text),
    answer
  };
}

function normalizeGeneratedQuestion(value: unknown, allowedTypes: AIGeneratedQuestionType[]): Question | null {
  if (!value || typeof value !== "object") return null;
  const item = value as {
    type?: unknown;
    stem?: unknown;
    options?: unknown;
    answer?: unknown;
    explain?: unknown;
    note?: unknown;
  };
  const type = normalizedGeneratedType(item.type);
  if (!type || !allowedTypes.includes(type)) return null;

  const question = normalizeQ({
    type,
    stem: item.stem,
    options: item.options,
    answer: item.answer,
    explain: item.explain,
    note: item.note
  });
  if (!question) return null;
  question.type = type;

  if (type === "choice") {
    const choice = normalizeChoiceOptions(item.options, question.answer);
    if (!choice) return null;
    question.options = choice.options;
    question.answer = choice.answer;
    return question;
  }

  question.options = [];
  if (type === "judge") {
    const answer = question.answer.trim();
    if (/^(对|正确|是|√|T|true|yes)$/i.test(answer)) {
      question.answer = "对";
      return question;
    }
    if (/^(错|错误|否|×|F|false|no)$/i.test(answer)) {
      question.answer = "错";
      return question;
    }
    return null;
  }

  return question.answer ? question : null;
}

export function parseGeneratedQuestions(
  content: string,
  requestedCount: number,
  allowedTypes: AIGeneratedQuestionType[],
  fallbackTitle: string
): AIQuestionResult {
  const parsed = extractJsonValue(content);
  let title = fallbackTitle;
  let rawQuestions: unknown;

  if (Array.isArray(parsed)) {
    rawQuestions = parsed;
  } else if (parsed && typeof parsed === "object") {
    const object = parsed as { title?: unknown; questions?: unknown };
    rawQuestions = object.questions;
    if (typeof object.title === "string" && object.title.trim()) title = object.title.trim();
  }

  if (!Array.isArray(rawQuestions)) {
    throw new AIRequestError("AI 返回的内容缺少题目列表，请重试", "parse");
  }

  const questions: Question[] = [];
  rawQuestions.forEach((item) => {
    const question = normalizeGeneratedQuestion(item, allowedTypes);
    if (question) questions.push(question);
  });

  if (!questions.length) {
    throw new AIRequestError("AI 返回的内容无法解析为有效题目，请重试", "parse");
  }

  const count = Math.min(
    MAX_GENERATED_QUESTIONS,
    Math.max(MIN_GENERATED_QUESTIONS, Math.trunc(requestedCount) || MIN_GENERATED_QUESTIONS)
  );
  const limited = questions.slice(0, count);
  const warning =
    limited.length < count ? `AI 只返回了 ${limited.length} 道有效题目（要求 ${count} 道）` : undefined;

  return {
    title,
    questions: limited,
    warning
  };
}

function formatOptionsForPrompt(question: Question): string {
  if (!question.options.length) return "无";
  return question.options.map((option, index) => String.fromCharCode(65 + index) + ". " + option).join("\n");
}

function imageText(text: string, maxLength: number): string {
  return text.length > maxLength ? text.slice(0, maxLength) + "……" : text;
}

function clampGeneratedCount(value: number): number {
  return Math.min(
    MAX_GENERATED_QUESTIONS,
    Math.max(MIN_GENERATED_QUESTIONS, Math.trunc(value) || MIN_GENERATED_QUESTIONS)
  );
}

export function buildGeneratePrompt(options: AIGenerateOptions): string {
  const count = clampGeneratedCount(options.count);
  const typeText =
    options.types.map((type) => TYPE_LABELS[type]).join("、") || "选择题、判断题、填空题、解答题";
  const subject = options.subject?.trim() || "";
  return [
    ...(subject ? ["学科：" + subject] : []),
    "主题/知识点：" + options.topic.trim(),
    "题量：" + count,
    "允许题型：" + typeText,
    "难度：" + DIFFICULTY_LABELS[options.difficulty],
    "补充要求：" + (options.instructions.trim() || "无"),
    "",
    "要求：",
    "1. 尽量生成 " + count + " 道符合要求的题；无法生成足够数量时按实际数量返回，不要凑数。",
    "2. choice：2–4 个选项，options 使用 \"A. \"、\"B. \" 等前缀；answer 只填一个选项字母。",
    "3. judge：options 为空数组，answer 只能是“对”或“错”。",
    "4. essay：options 为空数组，answer 写参考答案，explain 写简明解析。",
    "5. fill：options 为空数组，answer 写唯一、简洁的标准答案，explain 写简明解析。",
    "6. 题干不得泄露答案；不要生成重复题或只改数字的题。",
    "",
    "只返回：",
    QUESTION_JSON_EXAMPLE
  ].join("\n");
}

function splitMistakeNote(note: string): { answer: string; explain: string } {
  const text = note.trim();
  if (!text) return { answer: "未填写", explain: "无" };
  const answerMatch = text.match(/(?:^|\n)(?:参考)?答案\s*[:：]\s*(.+?)(?=\n|$)/);
  const explainMatch = text.match(/(?:^|\n)(?:解析|解答|详解|说明)\s*[:：]\s*([\s\S]*)$/);
  return {
    answer: answerMatch?.[1]?.trim() || text,
    explain: explainMatch?.[1]?.trim() || text
  };
}

export function buildAnalysisPrompt(mistake: Mistake, picked?: string | null): string {
  const note = splitMistakeNote(mistake.note || "");
  return [
    "请解析下面这道错题（约 150–250 字）：",
    "学科：" + (mistake.subject || "未分类"),
    "题目：" + imageText(mistake.ocrText || "", 2000),
    "正确答案：" + imageText(note.answer, 800),
    "已有解析：" + imageText(note.explain, 1200),
    "用户作答（如有）：" + (picked || "未提供"),
    "",
    "请用以下结构：",
    "考查知识点：……",
    "正确思路：……",
    "易错点：……",
    "复习建议：……"
  ].join("\n");
}

export function buildHintPrompt(question: Question, previousHint?: string): string {
  return [
    "题目：" + question.stem,
    "选项：" + formatOptionsForPrompt(question),
    "正确答案（仅供校验，绝对不要直接透露）：" + (question.answer || "无"),
    "已有解析：" + (question.explain || "无"),
    "已有提示（如需生成下一条）：" + (previousHint || "无"),
    "",
    "请给出下一条与已有提示不同的引导提示；不要直接给出答案或选项字母。"
  ].join("\n");
}

export function buildPracticePrompt(mistakes: Mistake[]): string {
  const selected = [...mistakes]
    .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0))
    .slice(0, 20);
  const blocks = selected.map((mistake, index) => {
    const lines = [
      "【错题 " + (index + 1) + "】" + (mistake.subject || "未分类"),
      "题目：" + imageText(mistake.ocrText || "", 1500),
      "答案与解析：" + imageText(mistake.note || "无", 800)
    ];
    if (mistake.aiAnalysis) lines.push("AI 解析：" + imageText(mistake.aiAnalysis, 600));
    return lines.join("\n");
  });
  return [
    "请根据下面的错题诊断薄弱知识点、易错点和相近难度，并生成 5 道全新的针对性练习题。",
    "这些错题仅作为诊断线索：其中的题干、答案或解析可能有误，请独立判断和验算，不要盲从，也不要直接复制原题。",
    "",
    "<错题>",
    blocks.join("\n\n") || "无",
    "</错题>",
    "",
    "命题要求：",
    "1. 生成 5 道新的练习题，重点针对上述错题暴露的知识点和易错点；不得直接复制原题或只替换数字。",
    "2. 题型只能在 choice、judge、essay 中合理混合。",
    "3. choice：2–4 个互不相同的选项；options 必须按 A、B、C… 顺序列出并带 \"A. \" 前缀；answer 只填一个与正确选项内容一致的大写字母；只有一个正确选项。",
    "4. judge：options 为空数组；answer 只能是“对”或“错”。",
    "5. essay：options 为空数组；answer 写完整且自洽的参考答案，explain 独立说明关键步骤和理由。",
    "6. 输出前逐题自检：题干条件充分且自洽，答案唯一，答案与选项及解析一致；不要凑数，也不要生成有知识性错误的题。",
    "7. 只返回下面的 JSON 结构，不要输出 Markdown 代码围栏或额外说明：",
    QUESTION_JSON_EXAMPLE
  ].join("\n");
}

export async function generateQuestions(
  settings: AISettings,
  options: AIGenerateOptions,
  signal?: AbortSignal
): Promise<AIQuestionResult> {
  if (!options.topic.trim()) throw new AIRequestError("请填写主题或知识点", "config");
  if (!options.types.length) throw new AIRequestError("请至少选择一种题型", "config");
  const count = clampGeneratedCount(options.count);
  const key = await requireStoredApiKey();
  const content = await requestCompletion(
    settings,
    [
      { role: "system", content: GENERATION_SYSTEM_PROMPT },
      { role: "user", content: buildGeneratePrompt({ ...options, count }) }
    ],
    key,
    { signal }
  );
  const fallbackTitle =
    "AI 生成 · " + (options.subject?.trim() ? options.subject.trim() + " · " : "") + options.topic.trim();
  return parseGeneratedQuestions(content, count, options.types, fallbackTitle);
}

export async function analyzeMistake(
  settings: AISettings,
  mistake: Mistake,
  picked?: string | null,
  signal?: AbortSignal
): Promise<string> {
  const key = await requireStoredApiKey();
  const content = await requestCompletion(
    settings,
    [
      { role: "system", content: ANALYSIS_SYSTEM_PROMPT },
      { role: "user", content: buildAnalysisPrompt(mistake, picked) }
    ],
    key,
    { signal }
  );
  const analysis = content.trim();
  if (!analysis) throw new AIRequestError("AI 没有返回分析内容", "empty");
  return analysis;
}

export function buildMistakeTagsPrompt(mistake: Mistake): string {
  const note = splitMistakeNote(mistake.note || "");
  return [
    "请为下面这道错题生成 1–" + MAX_AI_MISTAKE_TAGS + " 个分类标签。",
    "学科：" + (mistake.subject || "未分类"),
    "所在练习主题：" + (mistake.practiceTopic || mistake.source || "未分类"),
    "题目：" + imageText(mistake.ocrText || "", 1800),
    "答案：" + imageText(note.answer, 600),
    "解析：" + imageText(mistake.aiAnalysis || note.explain, 1000),
    "",
    "规则：",
    "1. 标签应是具体知识点或题型，如“函数”“导数”“三角函数”“概率分布”，不要只写“数学”“考试”等泛称。",
    "2. 只使用题干和解析能够支持的标签；信息不足时可使用所在练习主题。",
    "3. 每个标签 2–12 个字，去掉 #，不重复，返回 1–5 个。",
    '4. 只返回：{"tags":["标签1","标签2"]}'
  ].join("\n");
}

export async function classifyMistakeTags(
  settings: AISettings,
  mistake: Mistake,
  signal?: AbortSignal
): Promise<string[]> {
  const key = await requireStoredApiKey();
  const content = await requestCompletion(
    settings,
    [
      { role: "system", content: MISTAKE_TAGS_SYSTEM_PROMPT },
      { role: "user", content: buildMistakeTagsPrompt(mistake) }
    ],
    key,
    { signal }
  );
  return parseMistakeTags(content);
}

export function parseMistakeTags(content: string): string[] {
  const parsed = extractJsonValue(content);
  const rawTags = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { tags?: unknown }).tags)
      ? (parsed as { tags: unknown[] }).tags
      : null;
  const tags = normalizeMistakeTags(rawTags, MAX_AI_MISTAKE_TAGS);
  if (!tags.length) throw new AIRequestError("AI 没有返回可用的分类标签", "parse");
  return tags;
}

export async function generateHint(
  settings: AISettings,
  question: Question,
  previousHint?: string,
  signal?: AbortSignal
): Promise<string> {
  const key = await requireStoredApiKey();
  const content = await requestCompletion(
    settings,
    [
      { role: "system", content: HINT_SYSTEM_PROMPT },
      { role: "user", content: buildHintPrompt(question, previousHint) }
    ],
    key,
    { signal }
  );
  const hint = content.trim();
  if (!hint) throw new AIRequestError("AI 没有返回提示", "empty");
  return hint;
}

export async function generatePractice(
  settings: AISettings,
  mistakes: Mistake[],
  signal?: AbortSignal
): Promise<AIQuestionResult> {
  if (!mistakes.length) throw new AIRequestError("当前没有可用于生成练习的错题", "config");
  const key = await requireStoredApiKey();
  const content = await requestCompletion(
    settings,
    [
      { role: "system", content: PRACTICE_SYSTEM_PROMPT },
      { role: "user", content: buildPracticePrompt(mistakes) }
    ],
    key,
    { signal }
  );
  const today = new Date();
  const fallbackTitle = "错题针对练习 · " + (today.getMonth() + 1) + "月" + today.getDate() + "日";
  const result = parseGeneratedQuestions(content, 5, ["choice", "judge", "essay"], fallbackTitle);
  return { ...result, title: fallbackTitle };
}

const TARGETED_PRACTICE_SYSTEM_PROMPT =
  "你是严谨的中文题库命题老师。错题只用于诊断薄弱知识点，答案或解析可能有误，必须独立判断和验算。根据用户给定的每个练习槽位及其源错题 ID，为每个槽位生成一道全新题目，不得复制原题或只替换数字。只输出合法 JSON 对象，不要 Markdown、代码围栏或额外说明。每题条件充分、自洽、答案唯一，答案与解析一致。题型只能使用 choice、judge、fill、essay。";

export function buildTargetedPracticePrompt(slots: PracticePlanSlot[], mistakes: Mistake[]): string {
  const byId = new Map(mistakes.map((mistake) => [mistake.id, mistake]));
  const slotText = slots.map((slot, index) => {
    const sourceLines = slot.sourceIds.map((sourceId) => {
      const mistake = byId.get(sourceId);
      if (!mistake) return "ID " + sourceId + "：源题不存在";
      return [
        "ID " + mistake.id,
        "学科：" + (mistake.subject || "未分类"),
        ...(mistake.tags?.length ? ["分类标签：" + mistake.tags.join("、")] : []),
        "题目：" + imageText(mistake.ocrText || "", 900),
        "答案与解析：" + imageText(mistake.note || "无", 500),
        ...(mistake.aiAnalysis ? ["AI 解析：" + imageText(mistake.aiAnalysis, 400)] : [])
      ].join("\n");
    });
    return [
      "【槽位 " + slot.key + "（第 " + (index + 1) + " 题）】",
      sourceLines.join("\n\n")
    ].join("\n");
  });

  return [
    "请严格按照下面槽位逐题生成。不得增加、删除、合并槽位，也不得增删或替换 sourceIds。",
    "points 为每个源错题本次答对后建议增加的掌握分，必须是 1–100 的整数。通常建议不超过 30 分，但可依据薄弱程度、难度和关联强度调整。",
    "",
    "<槽位>",
    slotText.join("\n\n"),
    "</槽位>",
    "",
    "返回结构必须是：",
    '{"items":[{"key":"槽位 key","sourceIds":["必须原样回传"],"points":[{"sourceId":"必须原样回传","points":20}],"question":{"type":"choice|judge|fill|essay","stem":"题干","options":[],"answer":"答案","explain":"解析"}}]}',
    "",
    "规则：",
    "1. options 用 A.、B. 等前缀；选择题 answer 只填一个大写选项字母，判断、填空和解答题 options 为空数组。",
    "2. 每个 points 项必须与 sourceIds 一一对应。",
    "3. 每个槽位恰好返回一题，items 数量和 key 与输入完全一致。"
  ].join("\n");
}

function validSourcePointEntries(value: unknown, sourceIds: string[]): Record<string, number> | null {
  if (!Array.isArray(value) || value.length !== sourceIds.length) return null;
  const entries = value.map((entry) => {
    if (!entry || typeof entry !== "object") return null;
    const item = entry as { sourceId?: unknown; points?: unknown };
    if (typeof item.sourceId !== "string" || !sourceIds.includes(item.sourceId)) return null;
    return { sourceId: item.sourceId, points: normalizePracticePoints(item.points) };
  });
  if (entries.some((entry) => entry === null)) return null;
  const valid = entries as Array<{ sourceId: string; points: number }>;
  if (new Set(valid.map((entry) => entry.sourceId)).size !== sourceIds.length) return null;
  return Object.fromEntries(valid.map((entry) => [entry.sourceId, entry.points]));
}

export function parseTargetedPractice(
  content: string,
  slots: PracticePlanSlot[],
  mistakes: Mistake[]
): PracticeDraftItem[] {
  const parsed = extractJsonValue(content);
  if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as { items?: unknown }).items)) {
    throw new AIRequestError("AI 返回内容缺少 items，请重试", "parse");
  }
  const rawItems = (parsed as { items: unknown[] }).items;
  if (rawItems.length !== slots.length) {
    throw new AIRequestError("AI 返回的题目数量与练习槽位不一致，请重试", "parse");
  }

  const byId = new Map(mistakes.map((mistake) => [mistake.id, mistake]));
  const slotByKey = new Map(slots.map((slot) => [slot.key, slot]));
  const seenKeys = new Set<string>();
  const output: PracticeDraftItem[] = [];

  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object") throw new AIRequestError("AI 返回了无效题目，请重试", "parse");
    const item = raw as {
      key?: unknown;
      sourceIds?: unknown;
      points?: unknown;
      question?: unknown;
    };
    const key = typeof item.key === "string" ? item.key : "";
    const slot = slotByKey.get(key);
    if (!slot || seenKeys.has(key) || !Array.isArray(item.sourceIds)) {
      throw new AIRequestError("AI 返回了未预定或重复的练习槽位，请重试", "parse");
    }
    seenKeys.add(key);
    const sourceIds = item.sourceIds.map((value) => String(value));
    if (
      sourceIds.length !== slot.sourceIds.length ||
      new Set(sourceIds).size !== sourceIds.length ||
      !slot.sourceIds.every((sourceId) => sourceIds.includes(sourceId))
    ) {
      throw new AIRequestError("AI 改动了练习槽位的源错题 ID，请重试", "parse");
    }
    const question = normalizeGeneratedQuestion(item.question, ["choice", "judge", "fill", "essay"]);
    if (!question) throw new AIRequestError("AI 返回的题目无法解析，请重试", "parse");
    const points = validSourcePointEntries(item.points, sourceIds);
    if (!points) throw new AIRequestError("AI 返回的分值或源 ID 不完整，请重试", "parse");

    const sources = sourceIds.map((sourceId) => {
      const mistake = byId.get(sourceId);
      if (!mistake) throw new AIRequestError("生成期间源错题已不可用，请重新生成", "parse");
      return {
        id: mistake.id,
        questionId: mistake.questionId || mistake.id,
        stem: (mistake.ocrText || "").slice(0, 280),
        subject: mistake.subject || "未分类",
        mastered: !!mistake.mastered
      };
    });
    output.push({
      id: uid(),
      question: ensureQuestionId(question),
      title: "错题练习",
      sources,
      allocations: sources.map((source) => ({
        sourceId: source.id,
        points: source.mastered ? 0 : points[source.id],
        cycle: 1
      })),
      aiSuggestedPoints: true
    });
  }

  return output;
}

export async function generateTargetedPractice(
  settings: AISettings,
  slots: PracticePlanSlot[],
  mistakes: Mistake[],
  signal?: AbortSignal
): Promise<PracticeDraftItem[]> {
  if (!slots.length || slots.length > MAX_PRACTICE_BATCH) {
    throw new AIRequestError("每批需要 1–" + MAX_PRACTICE_BATCH + " 个练习槽位", "config");
  }
  const availableIds = new Set(mistakes.map((mistake) => mistake.id));
  if (
    slots.some(
      (slot) =>
        !slot.sourceIds.length ||
        slot.sourceIds.some((sourceId) => !availableIds.has(sourceId))
    )
  ) {
    throw new AIRequestError("每个槽位至少关联一道当前可用的源错题", "config");
  }
  const key = await requireStoredApiKey();
  const content = await requestCompletion(
    settings,
    [
      { role: "system", content: TARGETED_PRACTICE_SYSTEM_PROMPT },
      { role: "user", content: buildTargetedPracticePrompt(slots, mistakes) }
    ],
    key,
    { signal }
  );
  return parseTargetedPractice(content, slots, mistakes);
}

export async function testAIConnection(
  settings: AISettings,
  candidateKey?: string,
  signal?: AbortSignal
): Promise<string> {
  const key = candidateKey?.trim() || (await requireStoredApiKey());
  return requestCompletion(
    settings,
    [
      { role: "system", content: TEST_SYSTEM_PROMPT },
      { role: "user", content: "只回复 OK。" }
    ],
    key,
    { signal }
  );
}

export function getAIErrorMessage(error: unknown): string {
  if (error instanceof AIRequestError) return error.message;
  if (error instanceof DOMException && error.name === "AbortError") return "请求已取消";
  if (error instanceof Error && error.message) return error.message;
  return "AI 请求失败，请稍后重试";
}
