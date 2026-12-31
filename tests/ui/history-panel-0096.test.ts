import { describe, it, expect } from 'vitest';
import { AUTO_SNAPSHOT_INTERVAL_MS, createHistoryController, HISTORY_MESSAGES } from '../../src/ui/history-panel';
import { memoryHistoryStorage, type HistoryStorage } from '../../src/lib/version-history';
import type { PresetId } from '../../src/lib/rpage-io';

function setup(storage: HistoryStorage = memoryHistoryStorage()) {
  const doc = { preset: '2col' as PresetId, markdown: '# a\n' };
  let t = 1_000;
  const c = createHistoryController({
    storage,
    now: () => t,
    getCurrent: () => ({ ...doc }),
    setCurrent: (n) => { doc.preset = n.preset; doc.markdown = n.markdown; },
  });
  return { c, doc, storage, tick: (ms: number) => { t += ms; } };
}

describe('0096 history controller', () => {
  it('snapshot saves once, skips identical content, persists to storage', async () => {
    const { c, storage, tick } = setup();
    await c.init();
    expect(c.status()).toBe(HISTORY_MESSAGES.EMPTY);
    expect(await c.snapshot('첫 기록')).toBe(HISTORY_MESSAGES.SAVED);
    tick(10);
    expect(await c.snapshot()).toBe(HISTORY_MESSAGES.SAME);
    expect((await storage.load()).length).toBe(1);
    expect(c.rows()[0].label).toBe('첫 기록');
  });

  it('restore keeps current state as a snapshot first, then sets text', async () => {
    const { c, doc, tick } = setup();
    await c.init();
    await c.snapshot();
    const id = c.rows()[0].id;
    doc.markdown = '# b\nnew\n';
    tick(10);
    expect(await c.restore(id)).toBe(HISTORY_MESSAGES.RESTORED);
    expect(doc.markdown).toBe('# a\n');
    expect(c.rows().length).toBe(2);
    expect(c.rows()[0].label).toBe('복원 직전');
    expect(await c.restore('nope')).toBe(HISTORY_MESSAGES.NOT_FOUND);
  });

  it('autoSnapshot throttles to the interval and skips empty text', async () => {
    const { c, doc, tick } = setup();
    await c.init();
    tick(AUTO_SNAPSHOT_INTERVAL_MS);
    expect(await c.autoSnapshot()).toBe(true);
    doc.markdown = '# a\nmore\n';
    tick(1_000);
    expect(await c.autoSnapshot()).toBe(false);
    tick(AUTO_SNAPSHOT_INTERVAL_MS);
    expect(await c.autoSnapshot()).toBe(true);
    doc.markdown = '   ';
    tick(AUTO_SNAPSHOT_INTERVAL_MS);
    expect(await c.autoSnapshot()).toBe(false);
    expect(c.status()).toBe('기록 2건');
  });

  it('remove and line delta rows', async () => {
    const { c, doc, tick } = setup();
    await c.init();
    await c.snapshot();
    doc.markdown = '# a\nx\ny\n';
    const row = c.rows()[0];
    expect(row.added).toBe(2);
    expect(row.removed).toBe(0);
    tick(1);
    expect(await c.remove(row.id)).toBe(HISTORY_MESSAGES.REMOVED);
    expect(await c.remove(row.id)).toBe(HISTORY_MESSAGES.NOT_FOUND);
    expect(c.rows().length).toBe(0);
  });

  it('init loads stored list', async () => {
    const a = setup();
    await a.c.init();
    await a.c.snapshot();
    const b = setup(a.storage);
    await b.c.init();
    expect(b.c.rows().length).toBe(1);
  });
});
