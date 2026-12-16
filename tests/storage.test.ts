import { beforeEach, describe, expect, it } from "vitest";
import {
  BANK_KEY,
  MIS_KEY,
  PROG_KEY,
  SUB_KEY,
  loadBanks,
  loadMistakes,
  loadProgress,
  loadSubjects,
  saveBanks,
  saveMistakes,
  saveProgress
} from "../src/lib/storage";
import type { Bank, Progress } from "../src/types";

const memory = new Map<string, string>();
const localStorageMock: Storage = {
  get length() {
    return memory.size;
  },
  clear() {
    memory.clear();
  },
  getItem(key) {
    return memory.has(key) ? memory.get(key)! : null;
  },
  key(index) {
    return Array.from(memory.keys())[index] || null;
  },
  removeItem(key) {
    memory.delete(key);
  },
  setItem(key, value) {
    memory.set(key, String(value));
  }
};

Object.defineProperty(globalThis, "localStorage", {
  value: localStorageMock,
  configurable: true
});

describe("storage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("persists and reads banks, mistakes and subjects with the original keys", () => {
    const banks: Bank[] = [{ id: "b1", name: "题库", createdAt: 1, questions: [] }];
    saveBanks(banks);
    saveMistakes([]);
    localStorage.setItem(SUB_KEY, JSON.stringify(["数学"]));

    expect(localStorage.getItem(BANK_KEY)).toBe(JSON.stringify(banks));
    expect(loadBanks()).toEqual(banks);
    expect(loadMistakes()).toEqual([]);
    expect(loadSubjects()).toEqual(["数学"]);
  });

  it("returns empty arrays for invalid or non-array stored values", () => {
    localStorage.setItem(BANK_KEY, "not json");
    localStorage.setItem(MIS_KEY, JSON.stringify({}));
    expect(loadBanks()).toEqual([]);
    expect(loadMistakes()).toEqual([]);
  });

  it("removes progress when saving null and rejects progress without a bankId", () => {
    const progress: Progress = {
      bankId: "b1",
      name: "题库",
      idx: 1,
      correct: 0,
      wrong: 1,
      picked: "A",
      revealed: true,
      isCorrect: false,
      added: false,
      answers: [],
      savedAt: 1
    };

    saveProgress(progress);
    expect(localStorage.getItem(PROG_KEY)).toBe(JSON.stringify(progress));
    expect(loadProgress()).toEqual(progress);

    saveProgress(null);
    expect(localStorage.getItem(PROG_KEY)).toBeNull();
    expect(loadProgress()).toBeNull();

    localStorage.setItem(PROG_KEY, JSON.stringify({ name: "没有 bankId" }));
    expect(loadProgress()).toBeNull();
  });
});
