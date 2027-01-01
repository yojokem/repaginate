import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createZoneController, createZonePanel, ZONE_REMOVE_CANCELLED } from '../../src/ui/zone-panel';

// 0123: 풀기 확인을 거둔 Esc만 바깥으로 번지지 않는다. 기다리는 중이 아니면 Esc를 건드리지 않는다. 무료 · 게이트 0 · 저장 0.
type Ev = { key?: string; prevented: boolean; stopped: boolean; preventDefault(): void; stopPropagation(): void };
class N {
  children: N[] = [];
  textContent = '';
  className = '';
  type = '';
  hidden = false;
  id = '';
  attrs: Record<string, string> = {};
  private h: Record<string, Array<(e: Ev) => void>> = {};
  constructor(public tag: string) {}
  append(...n: N[]) { this.children.push(...n); }
  replaceChildren(...n: N[]) { this.children = n; }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  getAttribute(k: string) { return this.attrs[k] ?? null; }
  addEventListener(t: string, f: (e: Ev) => void) { (this.h[t] ??= []).push(f); }
  fire(t: string, key?: string): Ev {
    const e: Ev = { key, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
    (this.h[t] ?? []).forEach((f) => f(e));
    return e;
  }
  click() { this.fire('click'); }
  focus() {}
  contains(n: N): boolean { return n === this || this.children.some((c) => c.contains(n)); }
  querySelectorAll(tag: string): N[] { return this.children.flatMap((c) => [...(c.tag === tag ? [c] : []), ...c.querySelectorAll(tag)]); }
}
const doc = { activeElement: null as N | null, createElement: (t: string) => new N(t) };
const g = globalThis as { document?: unknown };
let prev: unknown;
beforeAll(() => { prev = g.document; g.document = doc; });
afterAll(() => { g.document = prev; });

describe('0123 zone panel Esc cancel does not bubble (free, no gate)', () => {
  it('stops propagation only when cancelling a pending locked remove', () => {
    const ctl = createZoneController(undefined, () => 't1');
    const p = createZonePanel(ctl, { getSelection: () => ({ start: 0, end: 5 }), textLength: () => 40, onStatus: () => {} });
    const el = p.el as unknown as N;
    const [, addBtn, status, list] = el.children;
    expect(el.fire('keydown', 'Escape').stopped).toBe(false);
    addBtn.click();
    list.children[0].children[1].click(); // 잠그기
    expect(el.fire('keydown', 'Escape').stopped).toBe(false);
    list.children[0].children[2].click(); // 구역 풀기 -> 확인 대기
    const e = el.fire('keydown', 'Escape');
    expect(e.prevented).toBe(true);
    expect(e.stopped).toBe(true);
    expect(status.textContent).toBe(ZONE_REMOVE_CANCELLED);
    expect(el.fire('keydown', 'Escape').stopped).toBe(false);
  });
});
