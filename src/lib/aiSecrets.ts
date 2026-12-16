const DB_NAME = "pocketQuizSecrets";
const STORE_NAME = "secrets";
const DB_VERSION = 1;
const RECORD_KEY = "ai-api-key";
const RECORD_VERSION = 1;
const ADDITIONAL_DATA = new TextEncoder().encode("pocket-quiz:ai-key:v1");

const encoder = new TextEncoder();
const decoder = new TextDecoder();

interface StoredSecretRecord {
  version: typeof RECORD_VERSION;
  cryptoKey: CryptoKey;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: Uint8Array<ArrayBuffer>;
}

export interface ApiKeyState {
  hasKey: boolean;
  persisted: boolean;
  supported: boolean;
}

let cachedKey: string | null = null;
let persisted = false;
let supported = false;
let loaded = false;
let initPromise: Promise<void> | null = null;

function hasSecureStorage(): boolean {
  return typeof indexedDB !== "undefined" && typeof crypto !== "undefined" && !!crypto.subtle;
}

function openSecretDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("无法打开安全存储"));
    request.onblocked = () => reject(new Error("安全存储被占用"));
  });
}

function readRecord(db: IDBDatabase): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).get(RECORD_KEY);
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error ?? new Error("读取密钥失败"));
  });
}

function writeRecord(db: IDBDatabase, record: StoredSecretRecord): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(record, RECORD_KEY);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("保存密钥失败"));
    transaction.onabort = () => reject(transaction.error ?? new Error("保存密钥失败"));
  });
}

function deleteRecord(db: IDBDatabase): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(RECORD_KEY);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("删除密钥失败"));
    transaction.onabort = () => reject(transaction.error ?? new Error("删除密钥失败"));
  });
}

function toBytes(value: unknown): Uint8Array<ArrayBuffer> | null {
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return null;
}

function isValidRecord(value: unknown): value is StoredSecretRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<StoredSecretRecord>;
  return (
    record.version === RECORD_VERSION &&
    record.cryptoKey instanceof CryptoKey &&
    record.cryptoKey.extractable === false &&
    record.cryptoKey.algorithm.name === "AES-GCM" &&
    toBytes(record.iv) !== null &&
    toBytes(record.ciphertext) !== null
  );
}

function normalizeRecord(value: unknown): StoredSecretRecord | null {
  if (!isValidRecord(value)) return null;
  return {
    version: RECORD_VERSION,
    cryptoKey: value.cryptoKey,
    iv: toBytes(value.iv)!,
    ciphertext: toBytes(value.ciphertext)!
  };
}

async function decryptRecord(record: StoredSecretRecord): Promise<string> {
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: record.iv, additionalData: ADDITIONAL_DATA },
    record.cryptoKey,
    record.ciphertext
  );
  return decoder.decode(plaintext);
}

function ensureLoaded(): Promise<void> {
  if (loaded) return Promise.resolve();
  if (initPromise) return initPromise;

  initPromise = (async () => {
    if (!hasSecureStorage()) {
      loaded = true;
      return;
    }

    let db: IDBDatabase | null = null;
    try {
      db = await openSecretDb();
      supported = true;
      const rawRecord = await readRecord(db);
      const record = normalizeRecord(rawRecord);
      if (!record) {
        if (rawRecord !== null) await deleteRecord(db).catch(() => undefined);
        cachedKey = null;
        return;
      }
      try {
        const key = await decryptRecord(record);
        if (key) {
          cachedKey = key;
          persisted = true;
        } else {
          await deleteRecord(db);
        }
      } catch {
        cachedKey = null;
        persisted = false;
        await deleteRecord(db).catch(() => undefined);
      }
    } catch {
      supported = false;
      cachedKey = null;
      persisted = false;
    } finally {
      db?.close();
      loaded = true;
    }
  })();

  return initPromise;
}

export async function loadApiKey(): Promise<string | null> {
  await ensureLoaded();
  return cachedKey;
}

export function getApiKeySync(): string | null {
  return cachedKey;
}

export function getApiKeyState(): ApiKeyState {
  return {
    hasKey: cachedKey !== null,
    persisted,
    supported
  };
}

export async function setApiKey(value: string): Promise<ApiKeyState> {
  const key = value.trim();
  if (!key) throw new Error("API Key 不能为空");

  await ensureLoaded();
  cachedKey = key;

  if (!supported) {
    persisted = false;
    return getApiKeyState();
  }

  let db: IDBDatabase | null = null;
  try {
    db = await openSecretDb();
    const previous = normalizeRecord(await readRecord(db));
    const cryptoKey =
      previous?.cryptoKey ??
      ((await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])) as CryptoKey);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: ADDITIONAL_DATA },
      cryptoKey,
      encoder.encode(key)
    );

    await writeRecord(db, {
      version: RECORD_VERSION,
      cryptoKey,
      iv,
      ciphertext: new Uint8Array(ciphertext)
    });
    persisted = true;
  } catch {
    persisted = false;
    if (db) await deleteRecord(db).catch(() => undefined);
  } finally {
    db?.close();
  }

  return getApiKeyState();
}

export async function clearApiKey(): Promise<void> {
  await ensureLoaded();
  if (supported) {
    let db: IDBDatabase | null = null;
    try {
      db = await openSecretDb();
      await deleteRecord(db);
    } finally {
      db?.close();
    }
  }
  cachedKey = null;
  persisted = false;
}
