// 0095: 로컬 버전 히스토리(0092) IndexedDB 어댑터 (무료 100% · 로컬 전용 · 네트워크 0).
// 초안과 같은 DB·같은 object store(repaginate_local/drafts)에 별도 키로 둔다.
// -> DB 버전 증가 0, 기존 draft-store 무변경, wipeAllLocalData(deleteDatabase) 한 번으로 함께 지워진다.
// UI 배선은 후속 패치(app.ts import 0).
import type { HistoryStorage, Snapshot } from './version-history';

export const HISTORY_DB_NAME = 'repaginate_local';
export const HISTORY_STORE_NAME = 'drafts';
export const HISTORY_KEY = 'history:v1';

type IdbFactoryLike = Pick<IDBFactory, 'open'>;

function openDb(factory: IdbFactoryLike): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = factory.open(HISTORY_DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(HISTORY_STORE_NAME);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function isSnapshot(x: unknown): x is Snapshot {
  if (!x || typeof x !== 'object') return false;
  const s = x as Record<string, unknown>;
  return (
    typeof s.id === 'string' &&
    typeof s.createdAt === 'number' &&
    typeof s.preset === 'string' &&
    typeof s.markdown === 'string' &&
    typeof s.bytes === 'number' &&
    typeof s.hash === 'string'
  );
}

/** 저장 실패(시크릿 모드·용량 초과)는 throw 하지 않고 'FAILED'를 돌려 앱 편집을 막지 않는다. */
export function idbHistoryStorage(
  factory: IdbFactoryLike | undefined = typeof indexedDB === 'undefined' ? undefined : indexedDB,
): HistoryStorage & { lastSave: () => 'OK' | 'FAILED' | null } {
  let last: 'OK' | 'FAILED' | null = null;
  return {
    lastSave: () => last,
    async load() {
      if (!factory) return [];
      let db: IDBDatabase | null = null;
      try {
        db = await openDb(factory);
        const raw = await new Promise<unknown>((resolve, reject) => {
          const tx = db!.transaction(HISTORY_STORE_NAME, 'readonly');
          const req = tx.objectStore(HISTORY_STORE_NAME).get(HISTORY_KEY);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        return Array.isArray(raw) ? raw.filter(isSnapshot).map((s) => ({ ...s })) : [];
      } catch {
        return [];
      } finally {
        db?.close();
      }
    },
    async save(list) {
      if (!factory) {
        last = 'FAILED';
        return;
      }
      let db: IDBDatabase | null = null;
      try {
        db = await openDb(factory);
        await new Promise<void>((resolve, reject) => {
          const tx = db!.transaction(HISTORY_STORE_NAME, 'readwrite');
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error ?? new Error('TX_ABORTED'));
          tx.objectStore(HISTORY_STORE_NAME).put(list.map((s) => ({ ...s })), HISTORY_KEY);
        });
        last = 'OK';
      } catch {
        last = 'FAILED';
      } finally {
        db?.close();
      }
    },
  };
}
