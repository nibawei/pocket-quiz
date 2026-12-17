import { useEffect, useRef, useState } from "react";
import type { AISettings } from "../types";
import type { ApiKeyState } from "../lib/aiSecrets";
import {
  AI_PROVIDER_PRESETS,
  getAIErrorMessage,
  isAISettingsComplete,
  testAIConnection,
  validateAIBaseUrl
} from "../lib/ai";

interface AISettingsViewProps {
  settings: AISettings;
  apiKeyState: ApiKeyState;
  secretsReady: boolean;
  onSave: (settings: AISettings, nextKey?: string) => Promise<ApiKeyState>;
  onClearKey: () => Promise<void>;
}

interface StatusMessage {
  kind: "success" | "warning" | "error";
  text: string;
}

function detectProviderId(baseUrl: string, model: string): string {
  const normalizedUrl = baseUrl.trim().replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
  const normalizedModel = model.trim();
  const matched = AI_PROVIDER_PRESETS.find(
    (preset) => preset.baseUrl === normalizedUrl && preset.model === normalizedModel
  );
  return matched?.id || "custom";
}

export function AISettingsView({ settings, apiKeyState, secretsReady, onSave, onClearKey }: AISettingsViewProps) {
  const [baseUrl, setBaseUrl] = useState(settings.baseUrl);
  const [model, setModel] = useState(settings.model);
  const [providerId, setProviderId] = useState(() => detectProviderId(settings.baseUrl, settings.model));
  const [apiKey, setApiKey] = useState("");
  const [autoAnalyze, setAutoAnalyze] = useState(settings.autoAnalyzeMistakes);
  const [busy, setBusy] = useState<"saving" | "testing" | "clearing" | null>(null);
  const [message, setMessage] = useState<StatusMessage | null>(null);
  const testAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => testAbortRef.current?.abort();
  }, []);

  const ready = secretsReady && apiKeyState.hasKey && isAISettingsComplete(settings);
  const keyStatus = !secretsReady
    ? "正在读取已保存的密钥…"
    : !apiKeyState.hasKey
      ? "尚未配置 API Key。"
      : apiKeyState.persisted
        ? "API Key 已加密保存在本机浏览器，会自动恢复，不需要重复输入。"
        : apiKeyState.supported
          ? "API Key 已在本页使用，但未能保存到本机；刷新后需要重新输入。"
          : "当前浏览器环境无法安全持久保存 API Key，仅在本次页面内存中使用。";

  function selectProvider(id: string): void {
    setProviderId(id);
    const preset = AI_PROVIDER_PRESETS.find((item) => item.id === id);
    if (!preset) return;
    setBaseUrl(preset.baseUrl);
    setModel(preset.model);
  }

  function validateForm(): AISettings | null {
    const baseUrlError = validateAIBaseUrl(baseUrl);
    if (baseUrlError) {
      setMessage({ kind: "error", text: baseUrlError });
      return null;
    }
    if (!model.trim()) {
      setMessage({ kind: "error", text: "请填写模型名称" });
      return null;
    }
    if (!apiKey.trim() && !apiKeyState.hasKey) {
      setMessage({ kind: "error", text: "请输入 API Key" });
      return null;
    }
    return {
      baseUrl: baseUrl.trim(),
      model: model.trim(),
      autoAnalyzeMistakes: autoAnalyze
    };
  }

  async function handleSave(): Promise<void> {
    if (busy) return;
    const next = validateForm();
    if (!next) return;
    setBusy("saving");
    setMessage(null);
    try {
      const nextState = await onSave(next, apiKey.trim() || undefined);
      setApiKey("");
      if (nextState.hasKey && !nextState.persisted) {
        setMessage({
          kind: "warning",
          text: "AI 设置已保存，但当前环境无法安全持久保存密钥；刷新后需要重新输入。"
        });
      } else {
        setMessage({ kind: "success", text: "AI 设置已保存" });
      }
    } catch (error) {
      setMessage({ kind: "error", text: getAIErrorMessage(error) });
    } finally {
      setBusy(null);
    }
  }

  async function handleTest(): Promise<void> {
    if (busy) return;
    const next = validateForm();
    if (!next) return;
    testAbortRef.current?.abort();
    const controller = new AbortController();
    testAbortRef.current = controller;
    setBusy("testing");
    setMessage(null);
    try {
      await testAIConnection(next, apiKey.trim() || undefined, controller.signal);
      if (!controller.signal.aborted) {
        setMessage({ kind: "success", text: "连接成功，模型已返回响应" });
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setMessage({ kind: "error", text: getAIErrorMessage(error) });
      }
    } finally {
      if (testAbortRef.current === controller) testAbortRef.current = null;
      setBusy(null);
    }
  }

  async function handleClearKey(): Promise<void> {
    if (busy || !apiKeyState.hasKey) return;
    if (!window.confirm("清除已保存的 API Key？相关 AI 功能会随之隐藏。")) return;
    setBusy("clearing");
    setMessage(null);
    try {
      await onClearKey();
      setApiKey("");
      setMessage({ kind: "success", text: "已清除 API Key" });
    } catch (error) {
      setMessage({ kind: "error", text: getAIErrorMessage(error) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className="sec-title">
        AI 设置 <span>{ready ? "已就绪" : "未配置"}</span>
      </div>

      <div className="card">
        <div className="hint" style={{ marginBottom: 12 }}>
          使用 OpenAI 兼容的 Chat Completions 接口。实际请求地址为 Base URL + /chat/completions；服务需允许浏览器跨域（CORS），否则请填写允许跨域的代理地址。
        </div>

        <div className="field">
          <span>服务商预设</span>
          <div className="ai-presets">
            {AI_PROVIDER_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={"ai-preset" + (providerId === preset.id ? " active" : "")}
                onClick={() => selectProvider(preset.id)}
              >
                {preset.name}
              </button>
            ))}
            <button
              type="button"
              className={"ai-preset" + (providerId === "custom" ? " active" : "")}
              onClick={() => selectProvider("custom")}
            >
              自定义
            </button>
          </div>
        </div>

        <label className="field">
          <span>API Base URL</span>
          <input
            id="aiBaseUrl"
            type="text"
            value={baseUrl}
            placeholder="https://api.deepseek.com/v1"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setBaseUrl(event.target.value);
              setProviderId("custom");
            }}
          />
        </label>

        <label className="field">
          <span>模型名称</span>
          <input
            id="aiModel"
            type="text"
            value={model}
            placeholder="deepseek-chat"
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setModel(event.target.value);
              setProviderId("custom");
            }}
          />
        </label>

        <label className="field">
          <span>API Key</span>
          <input
            id="aiApiKey"
            type="password"
            value={apiKey}
            placeholder={apiKeyState.hasKey ? "已配置；留空则保持不变" : "请输入 API Key"}
            autoComplete="new-password"
            spellCheck={false}
            onChange={(event) => setApiKey(event.target.value)}
          />
        </label>
        <div className="ai-key-state">{keyStatus}</div>
        <details className="ai-key-guide">
          <summary>如何获取 API Key？</summary>
          <div>
            <p><b>DeepSeek</b>：登录 platform.deepseek.com → API Keys → 创建并复制 Key。</p>
            <p><b>通义千问</b>：登录阿里云百炼控制台 → API-KEY 管理 → 创建 Key。</p>
            <p><b>Kimi</b>：登录 platform.moonshot.cn → API Key 管理 → 新建 Key。</p>
            <p><b>智谱 GLM</b>：登录 bigmodel.cn → 控制台 → API Key 管理 → 新建 Key。</p>
            <p><b>OpenAI</b>：登录 platform.openai.com → API keys → 创建 Secret Key。</p>
            <p>Key 前后不要保留空格。如控制台提示旧 Key 已过期或已删除，请重新生成。</p>
          </div>
        </details>

        <label className="ai-check">
          <input
            id="aiAutoAnalyze"
            type="checkbox"
            checked={autoAnalyze}
            onChange={(event) => setAutoAnalyze(event.target.checked)}
          />
          <span>加入错题后自动解析（同时整理分类标签，仅需一次模型调用）</span>
        </label>

        {message && <div className={"ai-message " + message.kind}>{message.text}</div>}

        <div className="row-actions" style={{ marginTop: 14 }}>
          <button
            type="button"
            className="ghost-btn"
            id="aiTestBtn"
            disabled={!secretsReady || !!busy}
            onClick={() => void handleTest()}
          >
            {busy === "testing" ? "测试中…" : "测试连接"}
          </button>
          <button
            type="button"
            className="primary-btn"
            id="aiSaveBtn"
            disabled={!secretsReady || !!busy}
            onClick={() => void handleSave()}
          >
            {busy === "saving" ? "保存中…" : "保存"}
          </button>
        </div>

        {apiKeyState.hasKey && (
          <button
            type="button"
            className="ghost-btn ai-clear-btn"
            id="aiClearKeyBtn"
            disabled={!!busy}
            onClick={() => void handleClearKey()}
          >
            清除已保存的 API Key
          </button>
        )}
      </div>

      <div className="card">
        <div className="hint">
          API Key 会使用 AES-GCM 加密后保存在本机浏览器（IndexedDB），不写入 localStorage，且不会随题目或错题导出。密钥只会发送到上方填写的 API 地址。
        </div>
        <div className="hint" style={{ marginTop: 8 }}>
          页面运行期间，同源脚本或浏览器扩展仍可能读取正在使用的密钥；请使用可信设备。测试连接会发送一次极小的模型请求，可能产生少量调用费用。
        </div>
      </div>
    </>
  );
}
