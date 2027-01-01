import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createZoneController, createZonePanel } from '../../src/ui/zone-panel';

// 0108: 접힌 자유 구역 패널 제목에 구역 수 표시. 0개면 '자유 구역' 그대로. 무료 · 게이트 0 · 저장 0.
class N {
  children: N[] = [];
  textContent = '';
  className = '';
  type = '';
  attrs: Record<string, string> = {};
  private h: Record<string, Array<() => void>> = {};
  constructor(public tag: string) {}
  append(...n: N[]) { this.children.push(...n); }
  replaceChildren(...n: N[]) { this.children = n; }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  getAttribute(k: string) { return this.attrs[k] ?? null; }
  addEventListener(t: string, f: () => void) { (this.h[t] ??= []).push(f); }
  click() { (this.h.click ?? []).forEach((f) => f()); }
  focus() {}
  contains(n: N): boolean { return n === this || this.children.some((c) => c.contains(n)); }
  querySelectorAll(tag: string): N[] { return this.children.flatMap((c) => [...(c.tag === tag ? [c] : []), ...c.querySelectorAll(tag)]); }
}
const doc = { activeElement: null as N | null, createElement: (t: string) => new N(t) };
const g = globalThis as { document?: unknown };
let prev: unknown;
beforeAll(() => { prev = g.document; g.document = doc; });
afterAll(() => { g.document = prev; });

describe('0108 zone panel summary count (free, no gate)', () => {
  it('shows count when zones exist and plain name at zero', () => {
    let i = 0;
    let sel = { start: 0, end: 5 };
    const ctl = createZoneController(undefined, () => `t${++i}`);
    const p = createZonePanel(ctl, { getSelection: () => sel, textLength: () => 40, onStatus: () => {} });
    const [summary, addBtn, , list] = (p.el as unknown as N).children;
    expect(summary.textContent).toBe('자유 구역');
    addBtn.click();
    expect(summary.textContent).toBe('자유 구역 · 1개');
    sel = { start: 10, end: 20 };
    addBtn.click();
    expect(summary.textContent).toBe('자유 구역 · 2개');
    const rm = list.querySelectorAll('button').filter((b) => b.textContent === '구역 풀기');
    rm[0].click();
    rm[1].click();
    expect(ctl.rows().length).toBe(0);
    expect(summary.textContent).toBe('자유 구역');
  });
});
