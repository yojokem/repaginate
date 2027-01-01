import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createZoneController, createZonePanel, zoneRowText } from '../../src/ui/zone-panel';

// 0135: 구역 행 글자는 한 번만 만들어 span과 잠금·풀기 버튼 이름에 같이 쓴다. 표시는 그대로. 무료 · 게이트 0 · 저장 0.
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

describe('0135 zone panel row line built once (free, no gate)', () => {
  it('span text and both button names share the same row line', () => {
    let i = 0;
    let sel = { start: 0, end: 5 };
    const ctl = createZoneController(undefined, () => `t${++i}`);
    const p = createZonePanel(ctl, { getSelection: () => sel, textLength: () => 40, onStatus: () => {} });
    const [, addBtn, , list] = (p.el as unknown as N).children;
    addBtn.click();
    sel = { start: 10, end: 20 };
    addBtn.click();
    list.querySelectorAll('button').find((b) => b.textContent === '잠그기')!.click();
    const rows = list.children;
    expect(rows.length).toBe(2);
    rows.forEach((li, k) => {
      const [span, lockBtn, rmBtn] = li.children;
      const line = zoneRowText(ctl.rows()[k]);
      expect(span.textContent).toBe(line);
      expect(lockBtn.getAttribute('aria-label')).toBe(`${line} ${lockBtn.textContent}`);
      expect(rmBtn.getAttribute('aria-label')).toBe(`${line} ${rmBtn.textContent}`);
    });
    expect(rows[0].children[0].textContent).toBe('블록 · 5자 · 잠김');
    expect(rows[1].children[0].textContent).toBe('블록 · 10자');
  });
});
