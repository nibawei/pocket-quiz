export type QuestionType = "choice" | "judge" | "essay" | "fill";

export interface Question {
  /** Stable identity retained across edits, copies and import/export. */
  id?: string;
  type: QuestionType;
  stem: string;
  options: string[];
  answer: string;
  explain: string;
}

export interface Bank {
  id: string;
  name: string;
  createdAt: number;
  questions: Question[];
}

export interface Mistake {
  id: string;
  /** Immutable source question identity. Equal to id for newly created mistakes. */
  questionId?: string;
  images: unknown[];
  ocrText: string;
  subject: string;
  tags: string[];
  difficulty: number;
  createdAt: number;
  stage: number;
  prof: number;
  nextReviewAt: number;
  answerImage: string;
  reviewLogs: unknown[];
  mastered: boolean;
  examDate: string | null;
  note: string;
  code: string;
  updatedAt: number;
  source?: string;
  aiAnalysis?: string;
  aiAnalysisAt?: number;
  /** The quiz title or practice name in which the mistake was encountered. */
  practiceTopic?: string;
  tagsSource?: "ai" | "topic" | "manual" | "existing";
  tagsUpdatedAt?: number;
  /** Projection of the transactional mistake-practice ledger. */
  practiceScore?: number;
  practiceCycle?: number;
}

export interface AISettings {
  baseUrl: string;
  model: string;
  autoAnalyzeMistakes: boolean;
}

export interface QuizState {
  bankId: string;
  name: string;
  list: Question[];
  idx: number;
  correct: number;
  wrong: number;
  picked: string | null;
  revealed: boolean;
  isCorrect: boolean;
  added: boolean;
  answers: unknown[];
}

export interface Progress {
  bankId: string;
  name: string;
  idx: number;
  correct: number;
  wrong: number;
  picked: string | null;
  revealed: boolean;
  isCorrect: boolean;
  added: boolean;
  answers: unknown[];
  savedAt: number;
}

export interface ImportDraft {
  questions: Question[];
  title: string;
}

export interface PracticeSourceSnapshot {
  id: string;
  questionId: string;
  stem: string;
  subject: string;
  mastered: boolean;
}

export interface PracticeAllocation {
  sourceId: string;
  points: number;
  cycle: number;
}

export interface PracticeItem {
  id: string;
  question: Question;
  title: string;
  sources: PracticeSourceSnapshot[];
  allocations: PracticeAllocation[];
}

export interface PracticeAnswer {
  text: string;
  picked: string | null;
}

export interface PracticeAward {
  sourceId: string;
  points: number;
  scoreAfter: number;
  mastered: boolean;
}

export interface PracticeAttempt {
  itemId: string;
  sessionId: string;
  answer: PracticeAnswer;
  objective: boolean;
  automaticCorrect: boolean | null;
  manualCorrect: boolean | null;
  submittedAt: number;
  confirmedAt: number | null;
  awards: PracticeAward[];
  skippedReasons: string[];
}

export interface PracticeRetry {
  answer: PracticeAnswer;
  submitted: boolean;
  revealed: boolean;
  selfCorrect: boolean | null;
}

export interface PracticeSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  currentIndex: number;
  completedAt: number | null;
  items: PracticeItem[];
  retries: Record<string, PracticeRetry>;
}

export interface PracticeSourceState {
  sourceId: string;
  questionId: string;
  cycle: number;
  score: number;
  mastered: boolean;
  deleted: boolean;
  updatedAt: number;
  lastResetOperationId?: string;
}

export interface PracticePlanSlot {
  key: string;
  sourceIds: string[];
}

export interface PracticeDraftItem extends PracticeItem {
  aiSuggestedPoints: boolean;
}

export type Tab = "home" | "mistakes" | "practice" | "format" | "ai";
export type Theme = "light" | "dark";
