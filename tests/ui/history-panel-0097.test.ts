import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { historyRowText, type HistoryRow } from '../../src/ui/history-panel';

const row = (over: Partial<HistoryRow> = {}): HistoryRow => ({
  id: 'a', createdAt: 0, preset: '2col', bytes: 3, added: 2, removed: 1, ...over,
});

describe('0097 history panel wiring', () => {
  it('row text shows label, age and line delta', () => {
    expect(historyRowText(row(), 30_000)).toBe('방금 · +2 -1줄');
    expect(historyRowText(row({ label: '첫 기록' }), 5 * 60_000)).toBe('첫 기록 · 5분 전 · +2 -1줄');
    expect(historyRowText(row(), 2 * 3_600_000)).toBe('2시간 전 · +2 -1줄');
  });

  it('app.ts wires one controller: init before auto snapshot, after draft save, re-read after wipe, no gate', () => {
    const app = readFileSync('src/ui/app.ts', 'utf8');
    expect(app).toContain("import { idbHistoryStorage } from '../lib/version-history-idb';");
    expect(app.match(/createHistoryController\(/g)?.length).toBe(1);
    const ready = app.indexOf('const historyReady = historyCtl.init()');
    const auto = app.indexOf('historyCtl.autoSnapshot()');
    expect(ready).toBeGreaterThan(0);
    expect(auto).toBeGreaterThan(app.indexOf('await saveDraft(preset, textarea.value, '));
    expect(app.slice(auto - 120, auto)).toContain('await historyReady;');
    expect(app).toContain('await historyCtl.init().catch(() => undefined); // 0097');
    const panel = readFileSync('src/ui/history-panel.ts', 'utf8');
    expect(panel).not.toMatch(/isPro|innerHTML|fetch\(|localStorage/);
  });
});
