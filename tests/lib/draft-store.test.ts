import { describe, it, expect, vi, afterEach } from 'vitest';
import { MAX_DRAFT_BYTES, saveDraft, loadDraft, wipeAllLocalData } from '../../src/lib/draft-store';

interface FakeTx {
  oncomplete: (() => void) | null;
  onerror: (() => void) | null;
  onabort: (() => void) | null;
  error: unknown;
  objectStore: () => { put: () => void; get: () => void };
}

function stubIndexedDB(behavior: { onPut?: (tx: FakeTx) => void } = {}) {
  const state = { closed: 0 };
  const fake = {
    open: () => {
      const req: Record<string, unknown> = {};
      const db = {
        close: () => {
          state.closed++;
        },
        transaction: () => {
          const tx: FakeTx = {
            oncomplete: null,
            onerror: null,
            onabort: null,
            error: null,
            objectStore: () => ({
              put: () => {
                behavior.onPut?.(tx);
              },
              get: () => {},
            }),
          };
          return tx;
        },
      };
      queueMicrotask(() => {
        req.result = db;
        (req.onsuccess as (() => void) | undefined)?.();
      });
      return req;
    },
  };
  vi.stubGlobal('indexedDB', fake);
  return state;
}

describe('draft-store (#298 + #296 2 MB 상한)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('초안 상한은 2 MB 로 통일돼 있다', () => {
    expect(MAX_DRAFT_BYTES).toBe(2 * 1024 * 1024);
  });

  it('2 MB 초과 초안은 저장소 접근 전에 STORAGE_QUOTA_EXCEEDED 로 막는다', async () => {
    const tooBig = 'a'.repeat(MAX_DRAFT_BYTES + 1);
    await expect(saveDraft('2col', tooBig)).resolves.toBe('STORAGE_QUOTA_EXCEEDED');
  });

  it('IndexedDB 가 없는 환경(시크릿 모드 등)에서도 앱을 중단하지 않는다', async () => {
    await expect(saveDraft('2col', '짧은 초안')).resolves.toBe('STORAGE_QUOTA_EXCEEDED');
    await expect(loadDraft()).resolves.toBeNull();
  });

  it('정상 저장은 OK를 반환하고 DB 연결을 닫는다', async () => {
    const state = stubIndexedDB({ onPut: (tx) => queueMicrotask(() => tx.oncomplete?.()) });
    await expect(saveDraft('report', '본문')).resolves.toBe('OK');
    expect(state.closed).toBe(1);
  });

  it('F11. 트랜잭션 abort(용량 초과) 시 onerror 없이도 STORAGE_QUOTA_EXCEEDED로 폴백한다', async () => {
    const state = stubIndexedDB({
      onPut: (tx) =>
        queueMicrotask(() => {
          tx.error = new Error('QuotaExceededError');
          tx.onabort?.();
        }),
    });
    await expect(saveDraft('2col', '초안')).resolves.toBe('STORAGE_QUOTA_EXCEEDED');
    expect(state.closed).toBe(1);
  });

  it('F11. wipeAllLocalData: deleteDatabase가 onblocked면 완료로 처리하지 않고 DELETE_BLOCKED로 거절한다', async () => {
    // 0182: DB 2개(초안·브랜드 키트)를 지우므로 요청도 호출마다 따로 만든다.
    const reqs: Record<string, unknown>[] = [];
    vi.stubGlobal('indexedDB', { deleteDatabase: () => { const r: Record<string, unknown> = {}; reqs.push(r); return r; } });
    vi.stubGlobal('localStorage', { clear: () => {} });
    const p = wipeAllLocalData();
    const pAssert = expect(p).rejects.toThrow('DELETE_BLOCKED');
    queueMicrotask(() => (reqs[0].onblocked as (() => void) | undefined)?.());
    await pAssert;
  });

  it('F11. wipeAllLocalData: onsuccess면 완료로 resolve한다', async () => {
    const reqs: Record<string, unknown>[] = [];
    vi.stubGlobal('indexedDB', { deleteDatabase: () => { const r: Record<string, unknown> = {}; reqs.push(r); return r; } });
    vi.stubGlobal('localStorage', { clear: () => {} });
    const p = wipeAllLocalData();
    queueMicrotask(() => reqs.forEach((r) => (r.onsuccess as (() => void) | undefined)?.()));
    await expect(p).resolves.toBeUndefined();
  });
});
