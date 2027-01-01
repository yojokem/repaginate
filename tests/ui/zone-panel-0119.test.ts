import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createZoneController, createZonePanel, ZONE_MESSAGES } from '../../src/ui/zone-panel';

// 0119: 추가 버튼이 빈 상태 안내 1줄(0116)을 설명으로 가리킨다. 무료 · 게이트 0 · 저장 0.
class N {
  children: N[] = [];
  textContent = '';
  className = '';
  type = '';
  id = '';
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

const make = () => {
  let i = 0;
  const ctl = createZoneController(undefined, () => `t${++i}`);
  const p = createZonePanel(ctl, { getSelection: () => ({ start: 0, end: 5 }), textLength: () => 40, onStatus: () => {} });
  return { ctl, kids: (p.el as unknown as N).children };
};

describe('0119 zone add button describedby empty hint (free, no gate)', () => {
  it('add button points at the hint; description empties once a zone exists', () => {
    const { ctl, kids } = make();
    const [, addBtn, , list, hint] = kids;
    expect(hint.id).toMatch(/^rp-zones-hint-\d+$/);
    expect(addBtn.getAttribute('aria-describedby')).toBe(hint.id);
    expect(hint.textContent).toBe(ZONE_MESSAGES.EMPTY_HINT);
    addBtn.click();
    expect(addBtn.getAttribute('aria-describedby')).toBe(hint.id);
    expect(hint.textContent).toBe('');
    list.querySelectorAll('button').filter((b) => b.textContent === '구역 풀기')[0].click();
    expect(ctl.rows().length).toBe(0);
    expect(hint.textContent).toBe(ZONE_MESSAGES.EMPTY_HINT);
  });
  it('two panels get distinct hint ids; child order unchanged', () => {
    const a = make().kids;
    const b = make().kids;
    expect(a.map((k) => k.tag)).toEqual(['summary', 'button', 'p', 'ul', 'p']);
    expect(a[4].id).not.toBe(b[4].id);
    expect(b[1].getAttribute('aria-describedby')).toBe(b[4].id);
  });
});
