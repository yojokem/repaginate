import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createZoneController, createZonePanel } from '../../src/ui/zone-panel';

// 0128: 한 번 다시 그릴 때 ctl.rows()를 한 번만 부른다(LOW-1005-1). 표시는 0126 그대로. 무료 · 게이트 0 · 저장 0.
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

describe('0128 zone panel refresh reads rows once (free, no gate)', () => {
  it('calls ctl.rows() exactly once per refresh and keeps the 0126 summary', () => {
    let i = 0;
    let sel = { start: 0, end: 5 };
    const base = createZoneController(undefined, () => `t${++i}`);
    let calls = 0;
    const ctl = new Proxy(base, {
      get(t, k, r) {
        if (k === 'rows') return () => { calls += 1; return t.rows(); };
        const v = Reflect.get(t, k, r);
        return typeof v === 'function' ? v.bind(t) : v;
      },
    });
    const p = createZonePanel(ctl, { getSelection: () => sel, textLength: () => 40, onStatus: () => {} });
    const [summary, addBtn, , list] = (p.el as unknown as N).children;
    addBtn.click();
    sel = { start: 10, end: 20 };
    addBtn.click();
    list.querySelectorAll('button').find((b) => b.textContent === '잠그기')!.click();
    expect(summary.textContent).toBe('자유 구역 · 2개 · 잠김 1개');
    calls = 0;
    p.refresh();
    expect(calls).toBe(1);
    expect(summary.textContent).toBe('자유 구역 · 2개 · 잠김 1개');
  });
});
