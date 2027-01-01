import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createZoneController, createZonePanel, ZONE_MESSAGES } from '../../src/ui/zone-panel';

// 0121: 구역 0개면 빈 목록(ul)을 숨긴다. 자식 순서·문구 무수정. 무료 · 게이트 0 · 저장 0.
class N {
  children: N[] = [];
  textContent = '';
  className = '';
  type = '';
  hidden = false;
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

describe('0121 zone panel hides empty list (free, no gate)', () => {
  it('list is hidden at zero zones and shown while zones exist', () => {
    let i = 0;
    const ctl = createZoneController(undefined, () => `t${++i}`);
    const p = createZonePanel(ctl, { getSelection: () => ({ start: 0, end: 5 }), textLength: () => 40, onStatus: () => {} });
    const kids = (p.el as unknown as N).children;
    expect(kids.map((k) => k.tag)).toEqual(['summary', 'button', 'p', 'ul', 'p']);
    const [, addBtn, , list] = kids;
    expect(list.hidden).toBe(true);
    p.refresh();
    expect(list.hidden).toBe(true);
    addBtn.click();
    expect(ctl.rows().length).toBe(1);
    expect(list.hidden).toBe(false);
    list.querySelectorAll('button').filter((b) => b.textContent === '구역 풀기')[0].click();
    expect(ctl.rows().length).toBe(0);
    expect(list.hidden).toBe(true);
    expect(list.getAttribute('aria-label')).toBe('자유 구역 목록');
  });
  it('messages unchanged', () => {
    expect(ZONE_MESSAGES.EMPTY_HINT).toContain('선택한 부분을 구역으로');
  });
});
