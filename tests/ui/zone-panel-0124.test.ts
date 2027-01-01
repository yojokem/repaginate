import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createZoneController, createZonePanel, ZONE_MESSAGES, ZONE_REMOVE_CANCELLED } from '../../src/ui/zone-panel';

// 0124: 잠긴 구역 풀기 확인 대기 중 패널을 접으면 확인을 거둔다. 무료 · 게이트 0 · 저장 0.
type Ev = { key?: string; prevented: boolean; preventDefault(): void };
class N {
  children: N[] = [];
  textContent = '';
  className = '';
  type = '';
  hidden = false;
  open = true;
  attrs: Record<string, string> = {};
  private h: Record<string, Array<(e: Ev) => void>> = {};
  constructor(public tag: string) {}
  append(...n: N[]) { this.children.push(...n); }
  replaceChildren(...n: N[]) { this.children = n; }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  getAttribute(k: string) { return this.attrs[k] ?? null; }
  addEventListener(t: string, f: (e: Ev) => void) { (this.h[t] ??= []).push(f); }
  fire(t: string, key?: string): Ev {
    const e: Ev = { key, prevented: false, preventDefault() { this.prevented = true; } };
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

function setup() {
  let i = 0;
  const ctl = createZoneController(undefined, () => `t${++i}`);
  const p = createZonePanel(ctl, { getSelection: () => ({ start: 0, end: 5 }), textLength: () => 40, onStatus: () => {} });
  const el = p.el as unknown as N;
  const [, addBtn, status, list] = el.children;
  addBtn.click();
  const btn = (label: string) => list.querySelectorAll('button').find((b) => b.textContent === label)!;
  return { ctl, el, status, btn };
}

describe('0124 zone panel collapse cancels pending locked remove (free, no gate)', () => {
  it('closing the panel while waiting keeps the zone and needs two clicks again', () => {
    const { ctl, el, status, btn } = setup();
    btn('잠그기').click();
    btn('구역 풀기').click();
    expect(btn('한 번 더 눌러 풀기')).toBeTruthy();
    el.open = false;
    el.fire('toggle');
    expect(status.textContent).toBe(ZONE_REMOVE_CANCELLED);
    expect(ctl.rows().length).toBe(1);
    el.open = true;
    el.fire('toggle');
    btn('구역 풀기').click();
    expect(ctl.rows().length).toBe(1);
    expect(status.textContent).toBe(ZONE_MESSAGES.CONFIRM_REMOVE_LOCKED);
  });
  it('toggle while not waiting, or opening, changes nothing', () => {
    const { el, status } = setup();
    const before = status.textContent;
    el.open = false;
    el.fire('toggle');
    expect(status.textContent).toBe(before);
    el.open = true;
    el.fire('toggle');
    expect(status.textContent).toBe(before);
  });
});
