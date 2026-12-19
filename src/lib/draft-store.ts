import type { PresetId } from './rpage-io';

const DB_NAME = 'repaginate_local';
const STORE_NAME = 'drafts';
const DRAFT_KEY = 'current';
export const MAX_DRAFT_BYTES = 2 * 1024 * 1024; // #296 2 MB 상한 통일

export interface LocalDraft {
  preset: PresetId;
  markdown: string;
  updatedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE_NAME);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveDraft(preset: PresetId, markdown: string): Promise<'OK' | 'STORAGE_QUOTA_EXCEEDED'> {
  if (new TextEncoder().encode(markdown).byteLength > MAX_DRAFT_BYTES) {
    return 'STORAGE_QUOTA_EXCEEDED';
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({ preset, markdown, updatedAt: Date.now() } satisfies LocalDraft, DRAFT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return 'OK';
  } catch {
    return 'STORAGE_QUOTA_EXCEEDED'; // 시크릿 모드·용량 초과 시 앱 중단 없이 #267 토스트로 폴백
  }
}

export async function loadDraft(): Promise<LocalDraft | null> {
  try {
    const db = await openDb();
    const res = await new Promise<LocalDraft | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(DRAFT_KEY);
      req.onsuccess = () => resolve((req.result as LocalDraft | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return res;
  } catch {
    return null;
  }
}

export async function wipeAllLocalData(): Promise<void> {
  try { localStorage.clear(); } catch { /* ignore */ }
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
}
