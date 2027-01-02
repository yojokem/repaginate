import type { PresetId, RpageExtra } from './rpage-io';
import { BRAND_KIT_DB_NAME } from './brand-kit';

const DB_NAME = 'repaginate_local';
const STORE_NAME = 'drafts';
const DRAFT_KEY = 'current';
export const MAX_DRAFT_BYTES = 2 * 1024 * 1024; // #296 2 MB 상한 통일

/** zones·columns는 저장된 그대로다. 쓰는 쪽에서 parseZones·parseColumns로 다시 거른다. */
export interface LocalDraft extends RpageExtra {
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

export async function saveDraft(preset: PresetId, markdown: string, extra: RpageExtra = {}): Promise<'OK' | 'STORAGE_QUOTA_EXCEEDED'> {
  if (new TextEncoder().encode(markdown).byteLength > MAX_DRAFT_BYTES) {
    return 'STORAGE_QUOTA_EXCEEDED';
  }
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      // 100-클로드B F11: IndexedDB 용량 초과는 보통 transaction abort로 온다 — onabort까지 받아야
      // onerror 없이도 영영 대기하지 않고 STORAGE_QUOTA_EXCEEDED 폴백으로 빠진다.
      tx.onabort = () => reject(tx.error ?? new Error('TX_ABORTED'));
      tx.objectStore(STORE_NAME).put({ preset, markdown, ...extra, updatedAt: Date.now() } satisfies LocalDraft, DRAFT_KEY);
    });
    return 'OK';
  } catch {
    return 'STORAGE_QUOTA_EXCEEDED'; // 시크릿 모드·용량 초과 시 앱 중단 없이 #267 토스트로 폴백
  } finally {
    db?.close(); // 실패 시에도 연결을 닫아 deleteDatabase가 blocked 되지 않게 한다
  }
}

export async function loadDraft(): Promise<LocalDraft | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDb();
    const res = await new Promise<LocalDraft | null>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(DRAFT_KEY);
      req.onsuccess = () => resolve((req.result as LocalDraft | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    return res;
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

/** 0182 (MED-1235-1): 이 기기에 저장하는 IndexedDB 전부. 초안·버전 기록(repaginate_local) + 브랜드 키트(repaginate_kits). */
export const LOCAL_DB_NAMES: readonly string[] = [DB_NAME, BRAND_KIT_DB_NAME];

function deleteDb(name: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new Error('DELETE_FAILED'));
    // 100-클로드B F11: 다른 탭·열린 연결이 남아 있으면 실제로 지워지기 전에 onblocked가 먼저 온다.
    // 삭제 완료로 오인하지 않도록 onblocked에서는 완료 처리하지 않고 DELETE_BLOCKED로 거절한다.
    req.onblocked = () => reject(new Error('DELETE_BLOCKED'));
  });
}

export async function wipeAllLocalData(): Promise<void> {
  try { localStorage.clear(); } catch { /* ignore */ }
  // 0182: 브랜드 키트 DB도 함께 지운다. 하나라도 실패·막힘이면 전체를 실패로 돌려 "모두 지웠습니다" 오인을 막는다.
  await Promise.all(LOCAL_DB_NAMES.map(deleteDb));
}
