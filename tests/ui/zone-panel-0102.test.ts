import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createZoneController, createZonePanel, ZONE_MESSAGES } from '../../src/ui/zone-panel';

// 0102 (LOW-931-1): 잠긴 구역의 구역 풀기는 두 번 눌러야 풀린다. 잠기지 않은 구역은 한 번에 풀린다.
class Node0 {
  children: Node0[] = [];
  textContent = '';
  className = '';
  type = '';
  attrs: Record<string, string> = {};
  private handlers: Record<string, Array<() => void>> = {};
  constructor(public tag: string) {}
  append(...n: Node0[]) { this.children.push(...n); }
  replaceChildren(...n: Node0[]) { this.children = n; }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  addEventListener(t: string, f: () => void) { (this.handlers[t] ??= []).push(f); }
  click() { (this.handlers.click ?? []).forEach((f) => f()); }
}
const g = globalThis as { document?: unknown };
let prev: unknown;
beforeAll(() => { prev = g.document; g.document = { createElement: (t: string) => new Node0(t) }; });
afterAll(() => { g.document = prev; });

function setup() {
  let i = 0;
  const ctl = createZoneController(undefined, () => `t${++i}`);
  const said: string[] = [];
  const p = createZonePanel(ctl, { getSelection: () => ({ start: 2, end: 9 }), textLength: () => 40, onStatus: (m) => said.push(m) });
  const el = p.el as unknown as Node0;
  const [, addBtn, , list] = el.children;
  addBtn.click();
  return { ctl, said, list };
}

describe('0102 locked zone remove confirm (free, no gate, not wired)', () => {
  it('locked zone needs a second press; other action clears the pending confirm', () => {
    const { ctl, said, list } = setup();
    list.children[0].children[1].click();
    expect(said.at(-1)).toBe(ZONE_MESSAGES.LOCKED);
    list.children[0].children[2].click();
    expect(said.at(-1)).toBe(ZONE_MESSAGES.CONFIRM_REMOVE_LOCKED);
    expect(ctl.rows().length).toBe(1);
    list.children[0].children[1].click();
    list.children[0].children[1].click();
    expect(said.at(-1)).toBe(ZONE_MESSAGES.LOCKED);
    list.children[0].children[2].click();
    expect(said.at(-1)).toBe(ZONE_MESSAGES.CONFIRM_REMOVE_LOCKED);
    expect(ctl.rows().length).toBe(1);
    list.children[0].children[2].click();
    expect(said.at(-1)).toBe(ZONE_MESSAGES.REMOVED);
    expect(ctl.rows().length).toBe(0);
  });

  it('unlocked zone is removed with one press', () => {
    const { ctl, said, list } = setup();
    list.children[0].children[2].click();
    expect(said.at(-1)).toBe(ZONE_MESSAGES.REMOVED);
    expect(ctl.rows().length).toBe(0);
  });
});
