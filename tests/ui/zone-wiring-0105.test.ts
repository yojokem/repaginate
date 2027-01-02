import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { diffTextEdit, diffTextEditAt } from '../../src/ui/text-edit-diff';
import { createZoneController } from '../../src/ui/zone-panel';
import { expectProSwitchIntact } from '../helpers/pro-switch';

describe('0105 zone panel app wiring (free, no gate, no .rpage zones)', () => {
  it('LOW-938-1: never splits a surrogate pair', () => {
    expect(diffTextEdit('a\u{1F600}b', 'a\u{1F601}b')).toEqual({ edit: { start: 1, end: 3 }, insertedLength: 2 });
    expect(diffTextEdit('\u{1F600}', '\u{1F600}\u{1F600}')).toEqual({ edit: { start: 2, end: 2 }, insertedLength: 2 });
  });

  it('LOW-938-2: caret picks the insert/delete spot in repeated chars', () => {
    expect(diffTextEditAt('aaa', 'aaaa', 1)).toEqual({ edit: { start: 0, end: 0 }, insertedLength: 1 });
    expect(diffTextEditAt('aaa', 'aa', 0)).toEqual({ edit: { start: 0, end: 1 }, insertedLength: 0 });
    expect(diffTextEditAt('abc', 'aXbc', 99)).toEqual(diffTextEdit('abc', 'aXbc'));
    // locked zone over the first "a": typing at the end is not blocked
    const c = createZoneController(undefined, () => 'z1');
    c.add({ start: 0, end: 2 }, 4);
    c.toggleLock('z1');
    const d = diffTextEditAt('aaab', 'aaaab', 4)!;
    expect(c.guard(d.edit)).toBeNull();
  });

  it('app.ts wires one controller, guards input and paste, resets on whole-text swaps', () => {
    const app = readFileSync('src/ui/app.ts', 'utf8');
    expect(app.match(/createZoneController\(/g)?.length).toBe(1);
    expect(app).toContain('editorCol.append(formatBar, textarea, historyPanel.el, zonePanel.el, reviewPanel.el); // 0137');
    expect(app).toContain('    if (zoneCtl.guard(d.edit)) {\n      textarea.value = zoneText;');
    expect(app.match(/if \(!syncZonesAfterInput\(\)\) return;/g)?.length).toBe(2);
    expect(app.match(/resetZones\(.*\); \/\/ 0105/g)?.length).toBeGreaterThanOrEqual(8);
    const rpage = readFileSync('src/lib/rpage-io.ts', 'utf8');
    expect(rpage).not.toContain('zoneCtl');
    expectProSwitchIntact();
    const block = app.slice(app.indexOf('// 0105: 자유 구역'), app.indexOf('editorCol.append(formatBar'));
    expect(block).not.toMatch(/isPro|gate\.|fetch\(|localStorage|innerHTML|saveDraft/);
  });
});
