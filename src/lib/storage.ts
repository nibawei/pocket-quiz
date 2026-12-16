import type { AISettings, Bank, Mistake, Progress } from "../types";

export const BANK_KEY = "webQuizBank";
export const MIS_KEY = "webMistakes";
export const SUB_KEY = "webSubjects";
export const PROG_KEY = "webQuizProgress";
export const AI_SETTINGS_KEY = "webQuizAI";

const DEFAULT_AI_SETTINGS: AISettings = {
  baseUrl: "",
  model: "",
  autoAnalyzeMistakes: true
};

export function loadList<T>(key: string): T[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? (value as T[]) : [];
  } catch {
    return [];
  }
}

export function saveList<T>(key: string, value: T[] | null | undefined): void {
  localStorage.setItem(key, JSON.stringify(value || []));
}

export function loadBanks(): Bank[] {
  return loadList<Bank>(BANK_KEY);
}

export function saveBanks(value: Bank[]): void {
  saveList(BANK_KEY, value);
}

export function loadMistakes(): Mistake[] {
  return loadList<Mistake>(MIS_KEY);
}

export function saveMistakes(value: Mistake[]): void {
  saveList(MIS_KEY, value);
}

export function loadSubjects(): string[] {
  return loadList<string>(SUB_KEY);
}

export function normalizeAISettings(value: unknown): AISettings {
  const data = value && typeof value === "object" ? (value as Partial<Record<keyof AISettings, unknown>>) : {};
  return {
    baseUrl: typeof data.baseUrl === "string" ? data.baseUrl.trim() : "",
    model: typeof data.model === "string" ? data.model.trim() : "",
    autoAnalyzeMistakes: typeof data.autoAnalyzeMistakes === "boolean" ? data.autoAnalyzeMistakes : true
  };
}

export function loadAISettings(): AISettings {
  try {
    const raw = localStorage.getItem(AI_SETTINGS_KEY);
    return raw ? normalizeAISettings(JSON.parse(raw)) : { ...DEFAULT_AI_SETTINGS };
  } catch {
    return { ...DEFAULT_AI_SETTINGS };
  }
}

export function saveAISettings(value: AISettings): void {
  localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(normalizeAISettings(value)));
}

export function loadProgress(): Progress | null {
  try {
    const value = JSON.parse(localStorage.getItem(PROG_KEY) || "null");
    return value && value.bankId ? (value as Progress) : null;
  } catch {
    return null;
  }
}

export function saveProgress(value: Progress | null): void {
  if (!value) {
    localStorage.removeItem(PROG_KEY);
    return;
  }
  localStorage.setItem(PROG_KEY, JSON.stringify(value));
}

export function clearProgress(): void {
  localStorage.removeItem(PROG_KEY);
}
