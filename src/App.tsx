import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, ReactNode } from "react";
import type { AISettings, Bank, ImportDraft, Mistake, Progress, Question, QuizState, Tab, Theme } from "./types";
import { Sidebar } from "./components/Sidebar";
import { HomeView } from "./components/HomeView";
import { ImportReview } from "./components/ImportReview";
import { TextImport } from "./components/TextImport";
import { AISettingsView } from "./components/AISettingsView";
import { AIGenerateView } from "./components/AIGenerateView";
import { QuizView } from "./components/QuizView";
import { ResultView } from "./components/ResultView";
import { MistakeBook } from "./components/MistakeBook";
import { MistakeEditor } from "./components/MistakeEditor";
import { FormatView } from "./components/FormatView";
import { BankMenu } from "./components/BankMenu";
import type { AIQuestionResult } from "./lib/ai";
import type { ApiKeyState } from "./lib/aiSecrets";
import { analyzeMistake, generateHint, getAIErrorMessage, isAISettingsComplete } from "./lib/ai";
import { clearApiKey, getApiKeyState, loadApiKey, setApiKey } from "./lib/aiSecrets";
import { download, uid } from "./lib/utils";
import {
  loadAISettings,
  loadBanks,
  loadMistakes,
  loadProgress,
  loadSubjects,
  saveAISettings,
  saveBanks,
  saveMistakes,
  saveProgress
} from "./lib/storage";
import { extractDocx, extractPdf } from "./lib/extractors";
import { looksLikeJsonImport, parseJsonQuestions, parseText } from "./lib/parser";
import { createMistake, isCorrect, toProgress } from "./lib/quiz";

interface BankMenuState {
  id: string;
  anchor: HTMLElement;
  left: number;
  top: number;
}

interface AIHintState {
  key: string;
  text: string;
  loading: boolean;
  error: string;
}

function createQuiz(bank: Bank): QuizState {
  return {
    bankId: bank.id,
    name: bank.name,
    list: bank.questions.slice(),
    idx: 0,
    correct: 0,
    wrong: 0,
    picked: null,
    revealed: false,
    isCorrect: false,
    added: false,
    answers: []
  };
}

export default function App() {
  const [banks, setBanks] = useState<Bank[]>(() => loadBanks());
  const [mistakes, setMistakes] = useState<Mistake[]>(() => loadMistakes());
  const [progress, setProgress] = useState<Progress | null>(() => loadProgress());
  const [tab, setTab] = useState<Tab>("home");
  const [theme, setTheme] = useState<Theme>("light");
  const [quiz, setQuiz] = useState<QuizState | null>(null);
  const [importDraft, setImportDraft] = useState<ImportDraft | null>(null);
  const [textImportOpen, setTextImportOpen] = useState(false);
  const [aiSettings, setAISettingsState] = useState<AISettings>(() => loadAISettings());
  const [apiKeyState, setApiKeyState] = useState<ApiKeyState>({ hasKey: false, persisted: false, supported: false });
  const [secretsReady, setSecretsReady] = useState(false);
  const [aiGenerateOpen, setAIGenerateOpen] = useState(false);
  const [aiHint, setAIHint] = useState<AIHintState | null>(null);
  const [analyzingMistakeIds, setAnalyzingMistakeIds] = useState<Set<string>>(() => new Set());
  const [editingMistakeId, setEditingMistakeId] = useState<string | null>(null);
  const [menu, setMenu] = useState<BankMenuState | null>(null);
  const [toastText, setToastText] = useState("");
  const [toastVisible, setToastVisible] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const hintAbortRef = useRef<AbortController | null>(null);
  const analyzingRef = useRef<Set<string>>(new Set());
  const aiReady = secretsReady && apiKeyState.hasKey && isAISettingsComplete(aiSettings);

  useEffect(() => {
    return () => {
      window.clearTimeout(toastTimer.current);
      hintAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadApiKey()
      .then(() => {
        if (cancelled) return;
        setApiKeyState(getApiKeyState());
        setSecretsReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setApiKeyState(getApiKeyState());
        setSecretsReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!menu) return;
    const closeOnOutsideClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".bank-menu")) return;
      if (target.closest(".bank-more")) return;
      setMenu(null);
    };
    const closeOnViewportChange = () => setMenu(null);
    document.addEventListener("click", closeOnOutsideClick);
    window.addEventListener("resize", closeOnViewportChange);
    window.visualViewport?.addEventListener("resize", closeOnViewportChange);
    return () => {
      document.removeEventListener("click", closeOnOutsideClick);
      window.removeEventListener("resize", closeOnViewportChange);
      window.visualViewport?.removeEventListener("resize", closeOnViewportChange);
    };
  }, [menu]);

  function showToast(message: string): void {
    setToastText(message);
    setToastVisible(true);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastVisible(false), 2200);
  }

  function commitBanks(nextBanks: Bank[]): void {
    setBanks(nextBanks);
    saveBanks(nextBanks);
  }

  function commitMistakes(nextMistakes: Mistake[]): void {
    setMistakes(nextMistakes);
    saveMistakes(nextMistakes);
  }

  function commitProgress(nextProgress: Progress | null): void {
    setProgress(nextProgress);
    saveProgress(nextProgress);
  }

  function clearAIHint(): void {
    hintAbortRef.current?.abort();
    hintAbortRef.current = null;
    setAIHint(null);
  }

  function beginQuiz(bank: Bank): void {
    if (!bank || !(bank.questions || []).length) {
      showToast("题库为空");
      return;
    }
    const next = createQuiz(bank);
    setQuiz(next);
    commitProgress(toProgress(next));
    setTab("home");
    setMenu(null);
    setImportDraft(null);
    setTextImportOpen(false);
    setAIGenerateOpen(false);
    clearAIHint();
    setEditingMistakeId(null);
  }

  function startQuiz(id: string): void {
    const bank = loadBanks().find((item) => item.id === id);
    if (!bank || !(bank.questions || []).length) {
      showToast("题库为空");
      return;
    }
    beginQuiz(bank);
  }

  function resumeProgress(): boolean {
    const stored = loadProgress();
    if (!stored) return false;
    const bank = loadBanks().find((item) => item.id === stored.bankId);
    if (!bank || !(bank.questions || []).length) {
      commitProgress(null);
      return false;
    }
    const next: QuizState = {
      bankId: bank.id,
      name: bank.name,
      list: bank.questions.slice(),
      idx: stored.idx || 0,
      correct: stored.correct || 0,
      wrong: stored.wrong || 0,
      picked: stored.picked || null,
      revealed: !!stored.revealed,
      isCorrect: !!stored.isCorrect,
      added: !!stored.added,
      answers: stored.answers || []
    };
    if (next.idx >= next.list.length) return false;
    setQuiz(next);
    setTab("home");
    clearAIHint();
    return true;
  }

  function handleTabClick(nextTab: Tab): void {
    if (tab === "home" && quiz && quiz.idx < quiz.list.length) {
      if (!window.confirm("正在答题，确定离开吗？进度将丢失。")) return;
      setQuiz(null);
    }
    setMenu(null);
    setEditingMistakeId(null);
    setImportDraft(null);
    setTextImportOpen(false);
    setAIGenerateOpen(false);
    clearAIHint();
    setTab(nextTab);
  }

  function handleToggleTheme(): void {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    document
      .querySelector<HTMLMetaElement>('meta[name="theme-color"]')
      ?.setAttribute("content", next === "dark" ? "#1C1B1A" : "#FAF7F2");
    setTheme(next);
  }

  function persistQuiz(next: QuizState): void {
    setQuiz(next);
    commitProgress(toProgress(next));
  }

  function handlePick(option: string): void {
    if (!quiz || quiz.revealed) return;
    persistQuiz({ ...quiz, picked: option });
  }

  function handleConfirm(): void {
    if (!quiz || !quiz.picked) return;
    const question = quiz.list[quiz.idx];
    const correct = isCorrect(question, quiz.picked);
    persistQuiz({
      ...quiz,
      isCorrect: correct,
      revealed: true,
      correct: quiz.correct + (correct ? 1 : 0),
      wrong: quiz.wrong + (correct ? 0 : 1)
    });
  }

  function handleShow(): void {
    if (!quiz) return;
    persistQuiz({ ...quiz, revealed: true });
  }

  function handleGotRight(): void {
    if (!quiz) return;
    persistQuiz({ ...quiz, added: true });
  }

  function handleNoAdd(): void {
    if (!quiz) return;
    persistQuiz({ ...quiz, added: true });
  }

  function handleAddWrong(): void {
    if (!quiz) return;
    const question = quiz.list[quiz.idx];
    const all = loadMistakes();
    const subjectList = loadSubjects();
    const mistake = createMistake(question, quiz.name, all, subjectList);
    commitMistakes([...all, mistake]);
    persistQuiz({ ...quiz, added: true });
    showToast("已加入错题本");
    if (aiReady && aiSettings.autoAnalyzeMistakes) {
      void runMistakeAnalysis(mistake.id, quiz.picked, false);
    }
  }

  function handleNext(): void {
    if (!quiz) return;
    clearAIHint();
    const next: QuizState = {
      ...quiz,
      idx: quiz.idx + 1,
      picked: null,
      revealed: false,
      isCorrect: false,
      added: false
    };
    if (next.idx >= next.list.length) {
      setQuiz(next);
      commitProgress(null);
    } else {
      persistQuiz(next);
    }
  }

  function handleQuit(): void {
    if (!quiz) return;
    commitProgress(toProgress(quiz));
    setQuiz(null);
    clearAIHint();
    showToast("进度已保存，可随时继续");
  }

  function handleResultHome(): void {
    setQuiz(null);
    commitProgress(null);
    clearAIHint();
    setTab("home");
  }

  function handleResultAgain(): void {
    if (!quiz) return;
    startQuiz(quiz.bankId);
  }

  function handleImportClick(): void {
    fileInputRef.current?.click();
  }

  function handleOpenTextImport(): void {
    setTab("home");
    setMenu(null);
    setImportDraft(null);
    setAIGenerateOpen(false);
    setTextImportOpen(true);
  }

  function handleCancelTextImport(): void {
    setTextImportOpen(false);
  }

  function handleParseTextInput(rawText: string): void {
    const input = rawText.trim();
    if (!input) {
      showToast("请输入题目文本");
      return;
    }

    let questions: Question[] = [];
    let title = "我的题库";
    let parsedJson = false;
    if (input.startsWith("{") || input.startsWith("[")) {
      try {
        const parsed = parseJsonQuestions(input, title);
        questions = parsed.questions;
        title = parsed.title;
        parsedJson = true;
      } catch {
        if (looksLikeJsonImport(input)) {
          showToast("JSON 解析失败");
          return;
        }
      }
    }
    if (!parsedJson) questions = parseText(rawText);

    if (!questions.length) {
      showToast("没识别到题目，请按格式检查文本");
      return;
    }
    setTextImportOpen(false);
    setImportDraft({ questions, title });
  }

  async function handleImportFile(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files && event.target.files[0];
    event.target.value = "";
    if (!file) return;

    const extension = (file.name || "").split(".").pop()?.toLowerCase() || "";
    if (["txt", "md", "docx", "pdf", "json"].indexOf(extension) < 0) {
      showToast("支持 TXT / MD / Word / PDF / JSON");
      return;
    }

    showToast("正在解析 " + file.name + " …");
    let text = "";
    try {
      if (extension === "docx") text = await extractDocx(file);
      else if (extension === "pdf") text = await extractPdf(file);
      else text = await file.text();
    } catch (error) {
      console.error(error);
      showToast("解析失败：" + (error instanceof Error ? error.message || "格式不支持" : "格式不支持"));
      return;
    }

    let questions: Question[] = [];
    let title = file.name.replace(/\.[^.]+$/, "");
    if (extension === "json") {
      try {
        const parsed = parseJsonQuestions(text, title);
        title = parsed.title;
        questions = parsed.questions;
      } catch {
        showToast("JSON 解析失败");
        return;
      }
    } else {
      questions = parseText(text);
    }

    if (!questions.length) {
      showToast("没识别到题目，请按格式检查文件");
      return;
    }

    setTab("home");
    setTextImportOpen(false);
    setAIGenerateOpen(false);
    setImportDraft({ questions, title: title || "我的题库" });
  }

  function handleCancelImport(): void {
    setImportDraft(null);
  }

  function handleSaveImport(name: string): void {
    if (!importDraft) return;
    const bank: Bank = {
      id: uid(),
      name,
      createdAt: Date.now(),
      questions: importDraft.questions
    };
    const nextBanks = [bank, ...loadBanks()];
    commitBanks(nextBanks);
    setImportDraft(null);
    beginQuiz(bank);
  }

  async function handleSaveAISettings(nextSettings: AISettings, nextKey?: string): Promise<ApiKeyState> {
    const normalized: AISettings = {
      baseUrl: nextSettings.baseUrl.trim(),
      model: nextSettings.model.trim(),
      autoAnalyzeMistakes: nextSettings.autoAnalyzeMistakes
    };
    saveAISettings(normalized);
    setAISettingsState(normalized);
    if (nextKey) {
      const state = await setApiKey(nextKey);
      setApiKeyState(state);
      return state;
    }
    return apiKeyState;
  }

  async function handleClearAIApiKey(): Promise<void> {
    await clearApiKey();
    setApiKeyState(getApiKeyState());
    clearAIHint();
  }

  function handleOpenAIGenerate(): void {
    if (!aiReady) {
      showToast("请先在「AI 设置」中配置模型与 API Key");
      setTab("ai");
      return;
    }
    setTab("home");
    setMenu(null);
    setImportDraft(null);
    setTextImportOpen(false);
    setEditingMistakeId(null);
    setAIGenerateOpen(true);
  }

  function handleAIGenerated(result: AIQuestionResult): void {
    setAIGenerateOpen(false);
    setTextImportOpen(false);
    setImportDraft({ questions: result.questions, title: result.title || "我的题库" });
    setTab("home");
    if (result.warning) showToast(result.warning);
  }

  function handleAIPracticeGenerated(result: AIQuestionResult): void {
    setQuiz(null);
    clearAIHint();
    setAIGenerateOpen(false);
    setTextImportOpen(false);
    setEditingMistakeId(null);
    setMenu(null);
    setImportDraft({ questions: result.questions, title: result.title || "错题针对练习" });
    setTab("home");
    if (result.warning) showToast(result.warning);
  }

  async function runMistakeAnalysis(id: string, picked?: string | null, manual = false): Promise<void> {
    if (!aiReady || analyzingRef.current.has(id)) return;
    const current = loadMistakes().find((item) => item.id === id);
    if (!current) return;
    analyzingRef.current.add(id);
    setAnalyzingMistakeIds(new Set(analyzingRef.current));
    try {
      const analysis = await analyzeMistake(aiSettings, current, picked);
      const latest = loadMistakes();
      const index = latest.findIndex((item) => item.id === id);
      if (index >= 0) {
        const next = latest.slice();
        next[index] = { ...next[index], aiAnalysis: analysis, aiAnalysisAt: Date.now() };
        commitMistakes(next);
        if (manual) showToast("AI 解析已生成");
      }
    } catch (error) {
      showToast("AI 解析失败：" + getAIErrorMessage(error));
    } finally {
      analyzingRef.current.delete(id);
      setAnalyzingMistakeIds(new Set(analyzingRef.current));
    }
  }

  function handleAnalyzeMistake(id: string): void {
    void runMistakeAnalysis(id, undefined, true);
  }

  function handleRequestHint(): void {
    if (!quiz || !aiReady) return;
    const question = quiz.list[quiz.idx];
    if (!question) return;
    const key = quiz.bankId + ":" + quiz.idx;
    const previous = aiHint && aiHint.key === key ? aiHint.text : "";
    hintAbortRef.current?.abort();
    const controller = new AbortController();
    hintAbortRef.current = controller;
    setAIHint({ key, text: previous, loading: true, error: "" });

    void generateHint(aiSettings, question, previous || undefined, controller.signal)
      .then((text) => {
        if (controller.signal.aborted) return;
        if (hintAbortRef.current === controller) hintAbortRef.current = null;
        setAIHint({ key, text, loading: false, error: "" });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (hintAbortRef.current === controller) hintAbortRef.current = null;
        setAIHint({ key, text: previous, loading: false, error: getAIErrorMessage(error) });
      });
  }

  function handleOpenMenu(id: string, anchor: HTMLElement): void {
    if (menu && menu.id === id && menu.anchor === anchor) {
      setMenu(null);
      return;
    }
    const bank = loadBanks().find((item) => item.id === id);
    if (!bank) return;
    const rect = anchor.getBoundingClientRect();
    const viewportWidth = window.visualViewport?.width ?? window.innerWidth;
    const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
    const left = Math.min(rect.right - 150, viewportWidth - 166);
    let top = rect.bottom + 6;
    if (top + 120 > viewportHeight) top = rect.top - 120;
    setMenu({ id, anchor, left: Math.max(8, left), top: Math.max(8, top) });
  }

  function handleRenameBank(id: string): void {
    const currentBanks = loadBanks();
    const bank = currentBanks.find((item) => item.id === id);
    if (!bank) return;
    const entered = window.prompt("重命名题库", bank.name || "");
    if (entered === null) return;
    const name = entered.trim();
    if (!name) {
      showToast("名称不能为空");
      return;
    }
    const nextBanks = currentBanks.map((item) => (item.id === id ? { ...item, name } : item));
    commitBanks(nextBanks);
    if (quiz && quiz.bankId === id) {
      persistQuiz({ ...quiz, name });
    }
    showToast("已重命名");
  }

  function handleDeleteBank(id: string): void {
    if (!window.confirm("删除这个题库？")) return;
    commitBanks(loadBanks().filter((item) => item.id !== id));
    if (progress && progress.bankId === id) commitProgress(null);
    if (quiz && quiz.bankId === id) setQuiz(null);
    showToast("已删除");
  }

  function handleResumeBank(): void {
    resumeProgress();
  }

  function handleEditMistake(id: string): void {
    if (!loadMistakes().some((item) => item.id === id)) return;
    setEditingMistakeId(id);
  }

  function handleDeleteMistake(id: string): void {
    if (!window.confirm("删除这道错题？")) return;
    commitMistakes(loadMistakes().filter((item) => item.id !== id));
  }

  function handleClearMistakes(): void {
    const all = loadMistakes();
    if (!all.length) {
      showToast("错题本是空的");
      return;
    }
    if (window.confirm(`确定清空全部 ${all.length} 道错题？此操作不可恢复。`)) {
      commitMistakes([]);
      showToast("已清空");
    }
  }

  function handleSaveMistake(stem: string, note: string): void {
    if (!editingMistakeId) return;
    const all = loadMistakes();
    const index = all.findIndex((item) => item.id === editingMistakeId);
    if (index >= 0) {
      const next = all.slice();
      next[index] = {
        ...next[index],
        ocrText: stem,
        note,
        updatedAt: Date.now()
      };
      commitMistakes(next);
      showToast("已保存");
    }
    setEditingMistakeId(null);
  }

  function exportForApp(): void {
    const all = loadMistakes();
    if (!all.length) {
      showToast("错题本是空的，没有可导出的题目");
      return;
    }
    const output = all.map((mistake) => ({
      id: mistake.id,
      images: mistake.images || [],
      ocrText: mistake.ocrText || "",
      subject: mistake.subject || "未分类",
      tags: mistake.tags || [],
      difficulty: mistake.difficulty || 1,
      createdAt: mistake.createdAt || Date.now(),
      stage: mistake.stage || 0,
      prof: mistake.prof != null ? mistake.prof : 0,
      nextReviewAt: mistake.nextReviewAt != null ? mistake.nextReviewAt : mistake.createdAt || Date.now(),
      answerImage: mistake.answerImage || "",
      reviewLogs: mistake.reviewLogs || [],
      mastered: !!mistake.mastered,
      examDate: mistake.examDate || null,
      note: mistake.note || "",
      code: mistake.code || "",
      updatedAt: mistake.updatedAt || mistake.createdAt || Date.now()
    }));
    const date = new Date();
    const stamp =
      date.getFullYear() +
      String(date.getMonth() + 1).padStart(2, "0") +
      String(date.getDate()).padStart(2, "0");
    download(JSON.stringify(output, null, 2), "随身小测错题_" + stamp + ".json", "application/json;charset=utf-8");
    showToast("已导出 " + output.length + " 道错题，可在手机APP「我的 → 导入数据」中导入");
  }

  const currentHint =
    quiz && aiHint && aiHint.key === quiz.bankId + ":" + quiz.idx
      ? { text: aiHint.text, loading: aiHint.loading, error: aiHint.error }
      : null;

  let page: ReactNode;
  if (tab === "home") {
    if (quiz) {
      page =
        quiz.idx >= quiz.list.length ? (
          <ResultView state={quiz} onHome={handleResultHome} onAgain={handleResultAgain} />
        ) : (
          <QuizView
            state={quiz}
            aiReady={aiReady}
            hint={currentHint}
            onPick={handlePick}
            onConfirm={handleConfirm}
            onShow={handleShow}
            onAddWrong={handleAddWrong}
            onGotRight={handleGotRight}
            onNoAdd={handleNoAdd}
            onNext={handleNext}
            onQuit={handleQuit}
            onRequestHint={handleRequestHint}
          />
        );
    } else if (importDraft) {
      page = <ImportReview draft={importDraft} onCancel={handleCancelImport} onSave={handleSaveImport} />;
    } else if (textImportOpen) {
      page = <TextImport onCancel={handleCancelTextImport} onParse={handleParseTextInput} />;
    } else if (aiGenerateOpen) {
      page = (
        <AIGenerateView
          settings={aiSettings}
          onCancel={() => setAIGenerateOpen(false)}
          onGenerated={handleAIGenerated}
        />
      );
    } else {
      page = (
        <HomeView
          banks={banks}
          progress={progress}
          aiReady={aiReady}
          onImport={handleImportClick}
          onTextImport={handleOpenTextImport}
          onAIGenerate={handleOpenAIGenerate}
          onOpenBank={startQuiz}
          onOpenMore={handleOpenMenu}
          onResume={handleResumeBank}
        />
      );
    }
  } else if (tab === "mistakes") {
    const editingMistake = editingMistakeId
      ? mistakes.find((item) => item.id === editingMistakeId)
      : undefined;
    page = editingMistake ? (
      <MistakeEditor
        key={editingMistake.id}
        mistake={editingMistake}
        onCancel={() => setEditingMistakeId(null)}
        onSave={handleSaveMistake}
      />
    ) : (
      <MistakeBook
        mistakes={mistakes}
        aiReady={aiReady}
        aiSettings={aiSettings}
        analyzingMistakeIds={analyzingMistakeIds}
        onEdit={handleEditMistake}
        onDelete={handleDeleteMistake}
        onClear={handleClearMistakes}
        onExport={exportForApp}
        onAnalyzeMistake={handleAnalyzeMistake}
        onAIPracticeGenerated={handleAIPracticeGenerated}
      />
    );
  } else if (tab === "format") {
    page = <FormatView />;
  } else {
    page = (
      <AISettingsView
        settings={aiSettings}
        apiKeyState={apiKeyState}
        secretsReady={secretsReady}
        onSave={handleSaveAISettings}
        onClearKey={handleClearAIApiKey}
      />
    );
  }

  return (
    <>
      <div className="app-shell">
        <Sidebar tab={tab} theme={theme} onTabClick={handleTabClick} onToggleTheme={handleToggleTheme} />
        <main className="main" id="main">
          <div id="page">{page}</div>
        </main>
      </div>

      <div className={"toast" + (toastVisible ? " show" : "")} id="toast">
        {toastText}
      </div>
      <input
        ref={fileInputRef}
        accept=".txt,.md,.docx,.pdf,.json"
        id="quizFile"
        type="file"
        style={{ display: "none" }}
        onChange={handleImportFile}
      />

      {menu && (
        <BankMenu
          left={menu.left}
          top={menu.top}
          showResume={!!progress && progress.bankId === menu.id}
          onRename={() => handleRenameBank(menu.id)}
          onDelete={() => handleDeleteBank(menu.id)}
          onResume={handleResumeBank}
          onClose={() => setMenu(null)}
        />
      )}
    </>
  );
}
