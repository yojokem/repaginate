import { describe, it, expect } from 'vitest';
import { HISTORY_KEY, idbHistoryStorage } from '../../src/lib/version-history-idb';
import { makeSnapshot, addSnapshot } from '../../src/lib/version-history';

function fakeFactory(opts: { abortPut?: boolean } = {}) {
  const store = new Map<string, unknown>();
  const state = { opened: 0, closed: 0 };
  const factory = {
    open: () => {
      state.opened++;
      const req: Record<string, any> = {};
      const db = {
        close: () => { state.closed++; },
        transaction: () => {
          const tx: Record<string, any> = { error: null };
          tx.objectStore = () => ({
            get: (k: string) => {
              const r: Record<string, any> = {};
              queueMicrotask(() => { r.result = store.get(k); r.onsuccess?.(); });
              return r;
            },
            put: (v: unknown, k: string) => {
              queueMicrotask(() => {
                if (opts.abortPut) { tx.onabort?.(); return; }
                store.set(k, structuredClone(v));
                tx.oncomplete?.();
              });
            },
          });
          return tx;
        },
      };
      queueMicrotask(() => { req.result = db; req.onsuccess?.(); });
      return req;
    },
  };
  return { factory: factory as unknown as IDBFactory, store, state };
}

describe('0095 version history IndexedDB adapter', () => {
  it('save -> load 왕복, 같은 DB 별도 키, 연결 닫힘', async () => {
    const f = fakeFactory();
    const s = idbHistoryStorage(f.factory);
    const list = addSnapshot([], makeSnapshot('report', '# a', 1)).list;
    await s.save(list);
    expect(s.lastSave()).toBe('OK');
    expect([...f.store.keys()]).toEqual([HISTORY_KEY]);
    expect(await s.load()).toEqual(list);
    expect(f.state.closed).toBe(f.state.opened);
  });
  it('비어 있거나 손상된 값은 버린다', async () => {
    const f = fakeFactory();
    const s = idbHistoryStorage(f.factory);
    expect(await s.load()).toEqual([]);
    f.store.set(HISTORY_KEY, [{ id: 1 }, makeSnapshot('report', 'x', 2)]);
    expect((await s.load()).map((x) => x.markdown)).toEqual(['x']);
  });
  it('용량 초과(abort)·indexedDB 없음은 throw 없이 FAILED', async () => {
    const s = idbHistoryStorage(fakeFactory({ abortPut: true }).factory);
    await expect(s.save([])).resolves.toBeUndefined();
    expect(s.lastSave()).toBe('FAILED');
    const none = idbHistoryStorage(undefined);
    expect(await none.load()).toEqual([]);
    await none.save([]);
    expect(none.lastSave()).toBe('FAILED');
  });
});
