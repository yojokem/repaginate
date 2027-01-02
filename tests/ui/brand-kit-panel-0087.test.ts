import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createKitStore, memoryKitBackend } from '../../src/lib/brand-kit';
import { createBrandKitController, KIT_MESSAGES } from '../../src/ui/brand-kit-panel';
import type { HeaderFooterPrefs } from '../../src/lib/rpage-io';
import { expectProSwitchIntact } from '../helpers/pro-switch';

function setup(isPro = true, hf: HeaderFooterPrefs | undefined = { header: 'ACME', numbering: 'n' }) {
  const store = createKitStore(memoryKitBackend());
  const state: { isPro: boolean; hf: HeaderFooterPrefs | undefined; writes: number } = { isPro, hf, writes: 0 };
  const ctl = createBrandKitController({
    store,
    getIsPro: () => state.isPro,
    getHf: () => state.hf,
    setHf: (h) => {
      state.hf = h;
      state.writes++;
    },
    confirmDelete: () => true,
  });
  return { store, state, ctl };
}

describe('0087 brand kit UI controller', () => {
  it('Free: save returns NOT_PRO and writes nothing', async () => {
    const { store, ctl } = setup(false);
    expect(await ctl.save('a')).toBe(KIT_MESSAGES.NOT_PRO);
    expect(await store.listKits()).toEqual([]);
  });
  it('Pro: save then apply restores hf only', async () => {
    const { store, state, ctl } = setup();
    expect(await ctl.save('회사')).toBe(KIT_MESSAGES.SAVED);
    const [kit] = await store.listKits();
    state.hf = { footerText: 'x' };
    expect(await ctl.apply(kit.id)).toBe(KIT_MESSAGES.APPLIED);
    expect(state.hf).toEqual(kit.hf);
    expect(state.writes).toBe(1);
  });
  it('no hf: save refuses with NO_HF', async () => {
    const { state, ctl } = setup();
    state.hf = undefined;
    expect(await ctl.save('a')).toBe(KIT_MESSAGES.NO_HF);
  });
  it('double click: second save while saving is ignored', async () => {
    const { store, ctl } = setup();
    const [a, b] = await Promise.all([ctl.save('a'), ctl.save('b')]);
    expect([a, b]).toEqual([KIT_MESSAGES.SAVED, '']);
    expect((await store.listKits()).length).toBe(1);
  });
  it('delete needs confirm', async () => {
    const { store, ctl } = setup();
    await ctl.save('a');
    const [kit] = await store.listKits();
    const noConfirm = createBrandKitController({ store, getIsPro: () => true, getHf: () => undefined, setHf: () => {}, confirmDelete: () => false });
    expect(await noConfirm.remove(kit.id)).toBe('');
    expect((await store.listKits()).length).toBe(1);
    expect(await ctl.remove(kit.id)).toBe(KIT_MESSAGES.DELETED);
    expect(await store.listKits()).toEqual([]);
  });
  it('app wiring: panel follows gate.isPro, ENABLE_PRO_UI stays false', () => {
    const app = readFileSync('src/ui/app.ts', 'utf8');
    expect(app).toMatch(/getIsPro: \(\) => gate\.isPro/);
    expect(app).toMatch(/brandKitPanel\.sync\(\); \/\/ 0087/);
    const panel = readFileSync('src/ui/brand-kit-panel.ts', 'utf8');
    expect(panel).toMatch(/el\.hidden = true;/);
    expect(panel).toMatch(/el\.hidden = !deps\.getIsPro\(\);/);
    expectProSwitchIntact();
  });
});
