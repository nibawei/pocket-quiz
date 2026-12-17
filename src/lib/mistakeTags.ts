import type { Mistake } from "../types";

export const MAX_MISTAKE_TAGS = 8;
export const MAX_AI_MISTAKE_TAGS = 5;

function cleanTag(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .trim()
    .replace(/^#+/, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 24);
}

export function normalizeMistakeTags(value: unknown, limit = MAX_MISTAKE_TAGS): string[] {
  const raw = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    const tag = cleanTag(entry);
    const key = tag.toLocaleLowerCase();
    if (!tag || seen.has(key)) continue;
    seen.add(key);
    result.push(tag);
    if (result.length >= limit) break;
  }
  return result;
}

export function parseManualMistakeTags(value: string): string[] {
  return normalizeMistakeTags(value.split(/[,，;；\n]+/));
}

export function inferPracticeTopic(source?: string): string {
  const text = (source || "").trim();
  if (!text) return "未分类";
  const separator = text.lastIndexOf("·");
  if (separator >= 0) {
    const topic = text.slice(separator + 1).trim();
    if (topic) return topic;
  }
  if (text === "随身小测网页版") return "未分类";
  return text;
}

/**
 * Normalizes legacy mistakes. Existing non-empty tags are treated as user data
 * and retained. Missing tags receive the practice topic as a safe fallback.
 */
export function ensureMistakeTags(mistake: Mistake, now = Date.now()): Mistake {
  const existingTags = normalizeMistakeTags(mistake.tags);
  const practiceTopic =
    typeof mistake.practiceTopic === "string" && mistake.practiceTopic.trim()
      ? mistake.practiceTopic.trim()
      : inferPracticeTopic(mistake.source);
  const tags = existingTags.length ? existingTags : [practiceTopic];
  const tagsSource =
    existingTags.length && mistake.tagsSource
      ? mistake.tagsSource
      : existingTags.length
        ? tags.every((tag) => tag === practiceTopic)
          ? "topic"
          : "existing"
        : "topic";
  const changed =
    practicesDiffer(mistake.tags, tags) ||
    mistake.practiceTopic !== practiceTopic ||
    mistake.tagsSource !== tagsSource;
  if (!changed) return mistake;
  return {
    ...mistake,
    tags,
    practiceTopic,
    tagsSource,
    tagsUpdatedAt: mistake.tagsUpdatedAt || now
  };
}

function practicesDiffer(current: unknown[], next: string[]): boolean {
  if (!Array.isArray(current) || current.length !== next.length) return true;
  return current.some((tag, index) => tag !== next[index]);
}

export function replaceMistakeTags(
  mistake: Mistake,
  tags: string[],
  source: NonNullable<Mistake["tagsSource"]>,
  now = Date.now()
): Mistake {
  const practiceTopic = mistake.practiceTopic || inferPracticeTopic(mistake.source);
  const cleaned = normalizeMistakeTags(tags);
  return {
    ...mistake,
    tags: cleaned.length ? cleaned : [practiceTopic],
    tagsSource: cleaned.length ? source : "topic",
    practiceTopic,
    tagsUpdatedAt: now
  };
}
