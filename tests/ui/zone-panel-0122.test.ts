import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createZoneController, createZonePanel, ZONE_MESSAGES } from '../../src/ui/zone-panel';

// 0122: 잠긴 구역 풀기 확인 대기 버튼만 aria-describedby로 상태줄을 가리킨다. 자식 순서·문구 무수정. 무료 · 게이트 0 · 저장 0.
class N {
  children: N[] = [];
  textContent = '';
  className = '';
  type = '';
  hidden = false;
  id = '';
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

describe('0122 pending locked remove button describedby status (free, no gate)', () => {
  it('only the pending remove button points at the status line', () => {
    const ctl = createZoneController(undefined, () => 't1');
    const p = createZonePanel(ctl, { getSelection: () => ({ start: 0, end: 5 }), textLength: () => 40, onStatus: () => {} });
    const kids = (p.el as unknown as N).children;
    expect(kids.map((k) => k.tag)).toEqual(['summary', 'button', 'p', 'ul', 'p']);
    const [, addBtn, status, list, hint] = kids;
    expect(status.id).toMatch(/^rp-zones-status-\d+$/);
    expect(status.id).not.toBe(hint.id);
    addBtn.click();
    const rm = () => list.children[0].children[2];
    expect(rm().getAttribute('aria-describedby')).toBeNull();
    list.children[0].children[1].click(); // lock
    expect(rm().getAttribute('aria-describedby')).toBeNull();
    rm().click(); // pending confirm
    expect(status.textContent).toBe(ZONE_MESSAGES.CONFIRM_REMOVE_LOCKED);
    expect(rm().getAttribute('aria-describedby')).toBe(status.id);
    rm().click(); // confirmed remove
    expect(status.textContent).toBe(ZONE_MESSAGES.REMOVED);
    expect(list.children.length).toBe(0);
  });
});
