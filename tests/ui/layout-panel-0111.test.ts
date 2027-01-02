import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { createLayoutPanel, layoutFromChoice, LAYOUT_MESSAGES } from '../../src/ui/layout-panel';
import { buildTypstPreamble } from '../../src/templates/presets';
import type { LayoutPrefs } from '../../src/lib/rpage-io';
import { expectProSwitchIntact } from '../helpers/pro-switch';

// 0111: 여백·글자 패널(878 무료 컨트롤). 무료 · 게이트 0 · .rpage 스키마 0.
class N {
  children: N[] = [];
  textContent = '';
  className = '';
  value = '';
  attrs: Record<string, string> = {};
  private h: Record<string, Array<() => void>> = {};
  constructor(public tag: string) {}
  append(...n: N[]) { this.children.push(...n); }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  addEventListener(t: string, f: () => void) { (this.h[t] ??= []).push(f); }
  fire(t: string) { (this.h[t] ?? []).forEach((f) => f()); }
}
const doc = { createElement: (t: string) => new N(t) };
const g = globalThis as { document?: unknown };
let prev: unknown;
beforeAll(() => { prev = g.document; g.document = doc; });
afterAll(() => { g.document = prev; });

describe('0111 layout panel (free, no gate)', () => {
  it('maps choices to LayoutPrefs', () => {
    expect(layoutFromChoice('base', 'base')).toBeUndefined();
    expect(layoutFromChoice('12', 'base')).toEqual({ marginMm: 12, fontPt: 10 });
    expect(layoutFromChoice('base', '9.5')).toEqual({ marginMm: 15, fontPt: 9.5 });
    expect(layoutFromChoice('20', '10.5')).toEqual({ marginMm: 20, fontPt: 10.5 });
    expect(layoutFromChoice('13', 'x')).toBeUndefined();
  });

  it('changes layout, syncs selects, resets to base', () => {
    let lp: LayoutPrefs | undefined;
    const msgs: string[] = [];
    const p = createLayoutPanel({ getLayout: () => lp, setLayout: (n) => { lp = n; }, onStatus: (m) => msgs.push(m) });
    const [summary, row] = (p.el as unknown as N).children;
    expect(summary.textContent).toBe('여백 · 글자');
    const [, marginSel, , fontSel] = row.children;
    expect(marginSel.children.map((o) => o.value)).toEqual(['base', '12', '15', '20']);
    expect(fontSel.children.map((o) => o.value)).toEqual(['base', '9.5', '10', '10.5']);
    expect(marginSel.value).toBe('base');
    marginSel.value = '12';
    marginSel.fire('change');
    expect(lp).toEqual({ marginMm: 12, fontPt: 10 });
    expect(fontSel.value).toBe('10');
    expect(msgs.at(-1)).toBe(LAYOUT_MESSAGES.APPLIED);
    marginSel.value = 'base';
    fontSel.value = 'base';
    fontSel.fire('change');
    expect(lp).toBeUndefined();
    expect(marginSel.value).toBe('base');
    expect(msgs.at(-1)).toBe(LAYOUT_MESSAGES.RESET);
    lp = { marginMm: 20, fontPt: 9.5 };
    p.refresh();
    expect(marginSel.value).toBe('20');
    expect(fontSel.value).toBe('9.5');
  });

  it('layout reaches the free preamble without Pro', () => {
    const out = buildTypstPreamble('outline', false, { marginMm: 12, fontPt: 10.5 });
    expect(out).toContain('x: 12mm');
    expect(out).toContain('size: 10.5pt');
  });

  it('is wired in app.ts with no gate and no storage', () => {
    const src = readFileSync('src/ui/layout-panel.ts', 'utf8');
    expect(src).not.toMatch(/isPro|ENABLE_PRO_UI|resolveFeatureGate|localStorage|indexedDB|fetch\(|innerHTML/);
    const app = readFileSync('src/ui/app.ts', 'utf8');
    expect(app).toMatch(/editorCol\.append\(layoutPanel\.el\)/);
    expect(app).toMatch(/fileHf = imported\.hf;\n\s*layoutPanel\.refresh\(\);/);
    const pro = readFileSync('src/ui/pro-modal.ts', 'utf8');
    expectProSwitchIntact();
  });
});
