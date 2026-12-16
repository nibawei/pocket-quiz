import { describe, expect, it } from "vitest";
import { clearApiKey, getApiKeyState, getApiKeySync, loadApiKey, setApiKey } from "../src/lib/aiSecrets";

describe("AI secret storage fallback", () => {
  it("keeps the key in memory when secure browser storage is unavailable", async () => {
    expect(await loadApiKey()).toBeNull();
    expect(getApiKeyState()).toEqual({ hasKey: false, persisted: false, supported: false });

    const state = await setApiKey("  test-secret-key  ");
    expect(state).toEqual({ hasKey: true, persisted: false, supported: false });
    expect(getApiKeySync()).toBe("test-secret-key");
    expect(await loadApiKey()).toBe("test-secret-key");

    await clearApiKey();
    expect(getApiKeyState()).toEqual({ hasKey: false, persisted: false, supported: false });
    expect(getApiKeySync()).toBeNull();
  });
});
