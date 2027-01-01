import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createLayoutPanel, sameLayout, LAYOUT_MESSAGES } from '../../src/ui/layout-panel';
import type { LayoutPrefs } from '../../src/lib/rpage-io';

// 0129: 여백·글자 패널에서 값이 안 바뀐 change는 재조판·안내를 생략한다(0127 hf 패널과 같은 규칙). 무료 · 게이트 0 · .rpage 스키마 0.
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

describe('0129 layout panel skips no-op change (free, no gate)', () => {
  it('sameLayout compares values; undefined only equals undefined', () => {
    expect(sameLayout(undefined, undefined)).toBe(true);
    expect(sameLayout(undefined, { marginMm: 15, fontPt: 10 })).toBe(false);
    expect(sameLayout({ marginMm: 15, fontPt: 10 }, { marginMm: 15, fontPt: 10 })).toBe(true);
    expect(sameLayout({ marginMm: 12, fontPt: 10 }, { marginMm: 15, fontPt: 10 })).toBe(false);
  });

  it('margin back to base while the value stays 15mm: no setLayout, no status, select shows 15', () => {
    let lp: LayoutPrefs | undefined = { marginMm: 15, fontPt: 10 };
    let sets = 0;
    const msgs: string[] = [];
    const p = createLayoutPanel({ getLayout: () => lp, setLayout: (n) => { sets += 1; lp = n; }, onStatus: (m) => msgs.push(m) });
    const [, row] = (p.el as unknown as N).children;
    const [, marginSel, , fontSel] = row.children;
    marginSel.value = 'base';
    marginSel.fire('change');
    expect(sets).toBe(0);
    expect(msgs).toEqual([]);
    expect(marginSel.value).toBe('15');
    fontSel.value = '10.5';
    fontSel.fire('change');
    expect(sets).toBe(1);
    expect(lp).toEqual({ marginMm: 15, fontPt: 10.5 });
    expect(msgs.at(-1)).toBe(LAYOUT_MESSAGES.APPLIED);
  });
});
