import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { copyKitName, createKitStore, memoryKitBackend, planRenameKit, type KitBackend } from '../../src/lib/brand-kit';
import { createBrandKitController, KIT_MESSAGES } from '../../src/ui/brand-kit-panel';
import type { HeaderFooterPrefs } from '../../src/lib/rpage-io';
import { expectProSwitchIntact } from '../helpers/pro-switch';

function setup(isPro = true, backend: KitBackend = memoryKitBackend()) {
  const store = createKitStore(backend);
  const state: { isPro: boolean; hf: HeaderFooterPrefs | undefined } = { isPro, hf: { header: 'ACME', numbering: 'n' } };
  const ctl = createBrandKitController({
    store,
    getIsPro: () => state.isPro,
    getHf: () => state.hf,
    setHf: (h) => {
      state.hf = h;
    },
    confirmDelete: () => true,
  });
  return { store, state, ctl };
}

describe('0088 brand kit rename · duplicate · error', () => {
  it('rename changes name only, hf and id kept', async () => {
    const { store, ctl } = setup();
    await ctl.save('회사');
    const [before] = await store.listKits();
    expect(await ctl.rename(before.id, '본사')).toBe(KIT_MESSAGES.RENAMED);
    const [after] = await store.listKits();
    expect(after.id).toBe(before.id);
    expect(after.name).toBe('본사');
    expect(after.hf).toEqual(before.hf);
  });
  it('rename with empty name is INVALID and keeps the kit', async () => {
    const { store, ctl } = setup();
    await ctl.save('회사');
    const [k] = await store.listKits();
    expect(await ctl.rename(k.id, '   ')).toBe(KIT_MESSAGES.INVALID);
    expect((await store.listKits())[0].name).toBe('회사');
  });
  it('duplicate adds a copy with a new id and the same hf, up to the 5 limit', async () => {
    const { store, ctl } = setup();
    await ctl.save('회사');
    const [k] = await store.listKits();
    expect(await ctl.duplicate(k.id)).toBe(KIT_MESSAGES.DUPLICATED);
    const kits = await store.listKits();
    expect(kits.length).toBe(2);
    expect(kits[1].id).not.toBe(k.id);
    expect(kits[1].name).toBe('회사 사본');
    expect(kits[1].hf).toEqual(k.hf);
    for (let i = 0; i < 3; i++) await ctl.duplicate(k.id);
    expect(await ctl.duplicate(k.id)).toBe(KIT_MESSAGES.LIMIT_COUNT);
    expect((await store.listKits()).length).toBe(5);
  });
  it('Free: rename and duplicate return NOT_PRO and write nothing', async () => {
    const { store, state, ctl } = setup();
    await ctl.save('회사');
    const [k] = await store.listKits();
    state.isPro = false;
    expect(await ctl.rename(k.id, 'x')).toBe(KIT_MESSAGES.NOT_PRO);
    expect(await ctl.duplicate(k.id)).toBe(KIT_MESSAGES.NOT_PRO);
    expect(await store.listKits()).toEqual([k]);
  });
  it('backend failure on read: memory fallback, no throw out of the controller', async () => {
    const broken: KitBackend = { read: () => Promise.reject(new Error('x')), write: () => Promise.reject(new Error('x')) };
    const { ctl } = setup(true, broken);
    expect(await ctl.save('a')).toBe(KIT_MESSAGES.SAVED);
  });
  it('store throwing is turned into one ERROR message', async () => {
    const throwing = {
      listKits: () => Promise.reject(new Error('boom')),
      saveKit: () => Promise.reject(new Error('boom')),
      deleteKit: () => Promise.reject(new Error('boom')),
      renameKit: () => Promise.reject(new Error('boom')),
      duplicateKit: () => Promise.reject(new Error('boom')),
    };
    const ctl = createBrandKitController({ store: throwing, getIsPro: () => true, getHf: () => ({ header: 'a' }), setHf: () => {}, confirmDelete: () => true });
    expect(await ctl.save('a')).toBe(KIT_MESSAGES.ERROR);
    expect(ctl.saving).toBe(false);
    expect(await ctl.apply('x')).toBe(KIT_MESSAGES.ERROR);
    expect(await ctl.rename('x', 'b')).toBe(KIT_MESSAGES.ERROR);
    expect(await ctl.duplicate('x')).toBe(KIT_MESSAGES.ERROR);
    expect(await ctl.remove('x')).toBe(KIT_MESSAGES.ERROR);
  });
  it('pure helpers: planRenameKit unknown id INVALID, copyKitName stays within 40 chars', () => {
    expect(planRenameKit([], 'nope', 'a', true, 0)).toEqual({ ok: false, reason: 'INVALID' });
    expect(planRenameKit([], 'nope', 'a', false, 0)).toEqual({ ok: false, reason: 'NOT_PRO' });
    expect(copyKitName('가'.repeat(40)).length).toBe(40);
    expect(copyKitName('가'.repeat(40)).endsWith(' 사본')).toBe(true);
  });
  it('panel keeps its own status line and 40px controls; still hidden by default', () => {
    const panel = readFileSync('src/ui/brand-kit-panel.ts', 'utf8');
    expect(panel).toMatch(/live\.setAttribute\('role', 'status'\)/);
    expect(panel).toMatch(/el\.hidden = true;/);
    const css = readFileSync('src/ui/styles.css', 'utf8');
    expect(css).toMatch(/\.rp-brand-kit-body button \{ box-sizing: border-box; min-height: 40px; \}/);
    expectProSwitchIntact();
  });
});
