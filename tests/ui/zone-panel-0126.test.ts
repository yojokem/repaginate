import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createZoneController, createZonePanel } from '../../src/ui/zone-panel';

// 0126: 잠긴 구역이 있으면 접힌 제목에 잠긴 수를 붙인다. 잠긴 구역이 없으면 0108 표시 그대로. 무료 · 게이트 0 · 저장 0.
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


describe('0126 zone panel summary shows locked count (free, no gate)', () => {
  it('appends locked count only while some zone is locked', () => {
    let i = 0;
    let sel = { start: 0, end: 5 };
    const ctl = createZoneController(undefined, () => `t${++i}`);
    const p = createZonePanel(ctl, { getSelection: () => sel, textLength: () => 40, onStatus: () => {} });
    const [summary, addBtn, , list] = (p.el as unknown as N).children;
    addBtn.click();
    sel = { start: 10, end: 20 };
    addBtn.click();
    expect(summary.textContent).toBe('자유 구역 · 2개');
    const lockBtn = () => list.querySelectorAll('button').find((b) => b.textContent === '잠그기')!;
    lockBtn().click();
    expect(summary.textContent).toBe('자유 구역 · 2개 · 잠김 1개');
    lockBtn().click();
    expect(summary.textContent).toBe('자유 구역 · 2개 · 잠김 2개');
    list.querySelectorAll('button').find((b) => b.textContent === '잠금 풀기')!.click();
    expect(summary.textContent).toBe('자유 구역 · 2개 · 잠김 1개');
    list.querySelectorAll('button').find((b) => b.textContent === '잠금 풀기')!.click();
    expect(summary.textContent).toBe('자유 구역 · 2개');
  });

  it('drops the locked part when the locked zone is removed', () => {
    const ctl = createZoneController(undefined, () => 'only');
    const p = createZonePanel(ctl, { getSelection: () => ({ start: 0, end: 5 }), textLength: () => 40, onStatus: () => {} });
    const [summary, addBtn, , list] = (p.el as unknown as N).children;
    addBtn.click();
    list.querySelectorAll('button').find((b) => b.textContent === '잠그기')!.click();
    expect(summary.textContent).toBe('자유 구역 · 1개 · 잠김 1개');
    list.querySelectorAll('button').find((b) => b.textContent === '구역 풀기')!.click();
    list.querySelectorAll('button').find((b) => b.textContent === '한 번 더 눌러 풀기')!.click();
    expect(ctl.rows().length).toBe(0);
    expect(summary.textContent).toBe('자유 구역');
  });
});
