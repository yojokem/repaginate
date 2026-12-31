import { describe, it, expect } from 'vitest';
import {
  MAX_KITS,
  MAX_KITS_BYTES,
  applyKit,
  createKitStore,
  kitsByteSize,
  memoryKitBackend,
  parseKits,
  planSaveKit,
  type BrandKit,
  type KitBackend,
} from '../../src/lib/brand-kit';

const hf = { header: '사내 보고서', footerText: 'ACME', numbering: 'n/total' as const };

describe('0084 brand kit', () => {
  it('parseKits round-trips and drops bad entries', () => {
    const good: BrandKit = { id: 'k1', name: '기본', hf, updatedAt: 1 };
    const out = parseKits([good, { id: 'bad id!', name: 'x', hf }, { id: 'k2', name: '', hf }, { id: 'k3', name: 'n', hf: {} }, 'str', { ...good }]);
    expect(out).toEqual([good]);
    expect(parseKits(JSON.parse(JSON.stringify(out)))).toEqual(out);
    expect(parseKits({})).toEqual([]);
  });

  it('caps at 5 kits and 16 KiB', () => {
    let kits: BrandKit[] = [];
    for (let i = 0; i < MAX_KITS; i++) {
      const r = planSaveKit(kits, `키트${i}`, hf, true, `k${i}`, i);
      expect(r.ok).toBe(true);
      if (r.ok) kits = r.kits;
    }
    const over = planSaveKit(kits, '여섯', hf, true, 'k9', 9);
    expect(over).toEqual({ ok: false, reason: 'LIMIT_COUNT' });
    expect(parseKits([...kits, { id: 'k9', name: 'x', hf, updatedAt: 0 }])).toHaveLength(MAX_KITS);
    expect(kitsByteSize(kits)).toBeLessThanOrEqual(MAX_KITS_BYTES);
  });

  it('rejects when byte total would exceed 16 KiB', () => {
    const big = 'x'.repeat(4000);
    const kits = Array.from({ length: 4 }, (_, i) => ({ id: `b${i}`, name: big, hf: { header: big }, updatedAt: 0 }) as BrandKit);
    expect(kitsByteSize(kits)).toBeGreaterThan(MAX_KITS_BYTES);
    expect(planSaveKit(kits, 'n', hf, true, 'z', 0)).toEqual({ ok: false, reason: 'LIMIT_BYTES' });
  });

  it('applyKit only replaces hf', () => {
    const kit: BrandKit = { id: 'k1', name: 'n', hf, updatedAt: 0 };
    const cur = { markdown: '# a', preset: 'report', layout: { marginMm: 15, fontPt: 10 }, hf: { header: 'old' } };
    const next = applyKit(kit, cur);
    expect(next.hf).toEqual(hf);
    expect(next.markdown).toBe(cur.markdown);
    expect(next.preset).toBe(cur.preset);
    expect(next.layout).toBe(cur.layout);
    expect(cur.hf).toEqual({ header: 'old' });
  });

  it('save refused when gate.isPro is false; existing kits kept', async () => {
    const store = createKitStore(memoryKitBackend());
    expect(await store.saveKit('n', hf, false)).toEqual({ ok: false, reason: 'NOT_PRO' });
    expect(planSaveKit([], 'n', hf, false, 'k', 0)).toEqual({ ok: false, reason: 'NOT_PRO' });
    const r = await store.saveKit('기본', hf, true);
    expect(r.ok).toBe(true);
    expect(await store.listKits()).toHaveLength(1);
    expect(await store.saveKit('', hf, true)).toEqual({ ok: false, reason: 'INVALID' });
    expect(await store.listKits()).toHaveLength(1);
    if (r.ok) expect(await store.deleteKit(r.kit.id)).toBe(true);
    expect(await store.listKits()).toHaveLength(0);
  });

  it('falls back to memory when primary storage fails', async () => {
    const broken: KitBackend = { read: () => Promise.reject(new Error('no idb')), write: () => Promise.reject(new Error('no idb')) };
    const store = createKitStore(broken);
    expect(await store.listKits()).toEqual([]);
    const r = await store.saveKit('기본', hf, true);
    expect(r.ok).toBe(true);
    expect(await store.listKits()).toHaveLength(1);
  });

  it('write failure reports STORAGE_QUOTA_EXCEEDED', async () => {
    const ro: KitBackend = { read: async () => [], write: () => Promise.reject(new Error('quota')) };
    expect(await createKitStore(ro).saveKit('n', hf, true)).toEqual({ ok: false, reason: 'STORAGE_QUOTA_EXCEEDED' });
  });
});
