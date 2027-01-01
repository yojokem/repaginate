import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createLayoutPanel } from '../../src/ui/layout-panel';
import type { LayoutPrefs } from '../../src/lib/rpage-io';

// 0136: 여백·글자 패널을 펼치면 지금 값으로 다시 맞춘다(hf 패널 0112와 같은 규칙). 무료 · 게이트 0 · .rpage 스키마 0.
class N {
  children: N[] = [];
  textContent = '';
  className = '';
  value = '';
  open = false;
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

describe('0136 layout panel refreshes on open (free, no gate)', () => {
  it('opening shows the current layout; closing changes nothing; no setLayout, no status', () => {
    let lp: LayoutPrefs | undefined = undefined;
    let sets = 0;
    const msgs: string[] = [];
    const p = createLayoutPanel({ getLayout: () => lp, setLayout: (n) => { sets += 1; lp = n; }, onStatus: (m) => msgs.push(m) });
    const el = p.el as unknown as N;
    const [, row] = el.children;
    const [, marginSel, , fontSel] = row.children;
    expect(marginSel.value).toBe('base');
    lp = { marginMm: 15, fontPt: 10.5 };
    el.open = false;
    el.fire('toggle');
    expect(marginSel.value).toBe('base');
    el.open = true;
    el.fire('toggle');
    expect(marginSel.value).toBe('15');
    expect(fontSel.value).toBe('10.5');
    expect(sets).toBe(0);
    expect(msgs).toEqual([]);
  });
});
