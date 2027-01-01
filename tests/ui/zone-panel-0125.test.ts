import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createZoneController, createZonePanel, ZONE_MESSAGES, ZONE_REMOVE_CANCELLED } from '../../src/ui/zone-panel';

// 0125: 기다리던 잠긴 구역이 바깥에서 사라지면 확인이 남지 않는다(Esc 전파 · 안내 줄). 무료 · 게이트 0 · 저장 0.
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

describe('0125 zone panel drops a stale pending locked remove (free, no gate)', () => {
  it('external removal clears the pending confirm so Esc is not swallowed', () => {
    const ctl = createZoneController(undefined, () => 't1');
    const p = createZonePanel(ctl, { getSelection: () => ({ start: 0, end: 5 }), textLength: () => 40, onStatus: () => {} });
    const el = p.el as unknown as N;
    const [, addBtn, status, list] = el.children;
    addBtn.click();
    list.children[0].children[1].click(); // 잠그기
    list.children[0].children[2].click(); // 구역 풀기 -> 확인 대기
    expect(status.textContent).toBe(ZONE_MESSAGES.CONFIRM_REMOVE_LOCKED);
    ctl.remove('t1'); // app.ts resetZones와 같은 바깥 제거
    p.refresh();
    expect(status.textContent).toBe('');
    const e = el.fire('keydown', 'Escape');
    expect(e.stopped).toBe(false);
    expect(e.prevented).toBe(false);
    expect(status.textContent).not.toBe(ZONE_REMOVE_CANCELLED);
  });
  it('keeps the pending confirm while the zone still exists', () => {
    const ctl = createZoneController(undefined, () => 't1');
    const p = createZonePanel(ctl, { getSelection: () => ({ start: 0, end: 5 }), textLength: () => 40, onStatus: () => {} });
    const el = p.el as unknown as N;
    const [, addBtn, status, list] = el.children;
    addBtn.click();
    list.children[0].children[1].click();
    list.children[0].children[2].click();
    p.refresh();
    expect(status.textContent).toBe(ZONE_MESSAGES.CONFIRM_REMOVE_LOCKED);
    expect(list.children[0].children[2].textContent).toBe('한 번 더 눌러 풀기');
    expect(el.fire('keydown', 'Escape').stopped).toBe(true);
  });
});
