import { describe, it, expect } from 'vitest';
import {
  MAX_KITS,
  MAX_KITS_BYTES,
  createKitStore,
  kitsByteSize,
  memoryKitBackend,
  parseKits,
  planSaveKit,
  type BrandKit,
  type KitBackend,
} from '../../src/lib/brand-kit';

const hf = { header: '사내 보고서', footerText: 'ACME', numbering: 'n/total' as const };

/** 읽기·쓰기 사이에 틈을 둬서 동시 호출이 실제로 겹치게 한다. */
function slowBackend(): KitBackend {
  const mem = memoryKitBackend();
  const tick = () => new Promise((r) => setTimeout(r, 1));
  return {
    read: async () => {
      await tick();
      return mem.read();
    },
    write: async (kits) => {
      await tick();
      await mem.write(kits);
    },
  };
}

describe('0085 brand kit store: concurrency and edge cases', () => {
  it('concurrent saves keep every kit (LOW-864-1)', async () => {
    const store = createKitStore(slowBackend());
    const rs = await Promise.all([store.saveKit('A', hf, true), store.saveKit('B', hf, true)]);
    expect(rs.every((r) => r.ok)).toBe(true);
    expect((await store.listKits()).map((k) => k.name).sort()).toEqual(['A', 'B']);
  });

  it('six concurrent saves: five kept, one LIMIT_COUNT', async () => {
    const store = createKitStore(slowBackend());
    const rs = await Promise.all(Array.from({ length: MAX_KITS + 1 }, (_, i) => store.saveKit(`키트${i}`, hf, true)));
    expect(rs.filter((r) => r.ok)).toHaveLength(MAX_KITS);
    expect(rs.filter((r) => !r.ok)).toEqual([{ ok: false, reason: 'LIMIT_COUNT' }]);
    expect(await store.listKits()).toHaveLength(MAX_KITS);
  });

  it('concurrent delete and save do not drop each other', async () => {
    const store = createKitStore(slowBackend());
    const a = await store.saveKit('A', hf, true);
    const b = await store.saveKit('B', hf, true);
    if (!a.ok || !b.ok) throw new Error('setup');
    const [del, c] = await Promise.all([store.deleteKit(a.kit.id), store.saveKit('C', hf, true)]);
    expect(del).toBe(true);
    expect(c.ok).toBe(true);
    expect((await store.listKits()).map((k) => k.name).sort()).toEqual(['B', 'C']);
  });

  it('queue keeps going after a failed write', async () => {
    const mem = memoryKitBackend();
    let fail = true;
    const flaky: KitBackend = {
      read: () => mem.read(),
      write: async (kits) => {
        if (fail) {
          fail = false;
          throw new Error('quota');
        }
        await mem.write(kits);
      },
    };
    const store = createKitStore(flaky);
    const [r1, r2] = await Promise.all([store.saveKit('A', hf, true), store.saveKit('B', hf, true)]);
    expect(r1).toEqual({ ok: false, reason: 'STORAGE_QUOTA_EXCEEDED' });
    expect(r2.ok).toBe(true);
    expect((await store.listKits()).map((k) => k.name)).toEqual(['B']);
  });

  it('corrupt stored values read as an empty list and can be overwritten', async () => {
    for (const bad of [null, undefined, 'x', 42, { a: 1 }, [null, 1, 'k']]) {
      const mem = memoryKitBackend();
      let written = false;
      const store = createKitStore({
        read: async () => (written ? mem.read() : bad),
        write: async (k) => {
          written = true;
          await mem.write(k);
        },
      });
      expect(await store.listKits()).toEqual([]);
      expect((await store.saveKit('기본', hf, true)).ok).toBe(true);
      expect(await store.listKits()).toHaveLength(1);
    }
  });

  it('NOT_PRO does not wait behind the queue and writes nothing', async () => {
    let writes = 0;
    const mem = memoryKitBackend();
    const counted: KitBackend = { read: () => mem.read(), write: async (k) => { writes++; await mem.write(k); } };
    const store = createKitStore(counted);
    expect(await store.saveKit('n', hf, false)).toEqual({ ok: false, reason: 'NOT_PRO' });
    expect(writes).toBe(0);
  });

  it('deleteKit on unknown id returns false and writes nothing', async () => {
    let writes = 0;
    const mem = memoryKitBackend();
    const counted: KitBackend = { read: () => mem.read(), write: async (k) => { writes++; await mem.write(k); } };
    expect(await createKitStore(counted).deleteKit('nope')).toBe(false);
    expect(writes).toBe(0);
  });

  it('16 KiB boundary: exactly at the limit is accepted, one byte over is refused', () => {
    const base: BrandKit[] = [{ id: 'k0', name: 'n', hf: { header: '' }, updatedAt: 0 }];
    const add = { id: 'k1', name: 'm', hf: { header: 'h' } };
    const one = planSaveKit([], add.name, add.hf, true, add.id, 0);
    if (!one.ok) throw new Error('setup');
    const pad = MAX_KITS_BYTES - kitsByteSize([...base, one.kit]);
    const atLimit: BrandKit[] = [{ ...base[0], hf: { header: 'x'.repeat(pad) } }];
    const ok = planSaveKit(atLimit, add.name, add.hf, true, add.id, 0);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(kitsByteSize(ok.kits)).toBe(MAX_KITS_BYTES);
    const over: BrandKit[] = [{ ...base[0], hf: { header: 'x'.repeat(pad + 1) } }];
    expect(planSaveKit(over, add.name, add.hf, true, add.id, 0)).toEqual({ ok: false, reason: 'LIMIT_BYTES' });
  });

  it('realistic worst case of 5 sanitized kits stays under 16 KiB (INFO-864-3)', () => {
    const long = '가'.repeat(200);
    let kits: BrandKit[] = [];
    for (let i = 0; i < MAX_KITS; i++) {
      const r = planSaveKit(kits, long, { header: long, footerText: long, numbering: 'n/total' }, true, `${'k'.repeat(63)}${i}`, Number.MAX_SAFE_INTEGER);
      expect(r.ok).toBe(true);
      if (r.ok) kits = r.kits;
    }
    expect(parseKits(JSON.parse(JSON.stringify(kits)))).toEqual(kits);
    expect(kitsByteSize(kits)).toBeLessThan(MAX_KITS_BYTES);
  });
});
