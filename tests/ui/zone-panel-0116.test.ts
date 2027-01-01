import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createZoneController, createZonePanel, ZONE_MESSAGES } from '../../src/ui/zone-panel';

// 0116: 구역 0개일 때만 쓰는 법 1줄. 기존 자식 순서(summary·추가·상태·목록) 유지. 무료 · 게이트 0 · 저장 0.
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

describe('0116 zone panel empty hint (free, no gate)', () => {
  it('shows hint at zero zones and hides it while zones exist', () => {
    let i = 0;
    const ctl = createZoneController(undefined, () => `t${++i}`);
    const p = createZonePanel(ctl, { getSelection: () => ({ start: 0, end: 5 }), textLength: () => 40, onStatus: () => {} });
    const kids = (p.el as unknown as N).children;
    expect(kids.map((k) => k.tag)).toEqual(['summary', 'button', 'p', 'ul', 'p']);
    const [, addBtn, , list, hint] = kids;
    expect(hint.className).toBe('rp-zones-hint');
    expect(hint.textContent).toBe(ZONE_MESSAGES.EMPTY_HINT);
    expect(hint.hidden).toBe(false);
    addBtn.click();
    expect(hint.hidden).toBe(true);
    expect(hint.textContent).toBe('');
    list.querySelectorAll('button').filter((b) => b.textContent === '구역 풀기')[0].click();
    expect(ctl.rows().length).toBe(0);
    expect(hint.hidden).toBe(false);
    expect(hint.textContent).toBe(ZONE_MESSAGES.EMPTY_HINT);
  });
  it('hint copy has no dash and names the add button', () => {
    expect(ZONE_MESSAGES.EMPTY_HINT).toContain('선택한 부분을 구역으로');
    expect(/[\u2013\u2014]/.test(ZONE_MESSAGES.EMPTY_HINT)).toBe(false);
  });
});
