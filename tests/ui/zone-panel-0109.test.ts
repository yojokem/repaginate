import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createZoneController, createZonePanel, ZONE_MESSAGES } from '../../src/ui/zone-panel';

// 0109: 잠긴 구역 풀기 확인 대기 중에는 버튼 글자가 바뀐다. 다른 동작이나 풀기 뒤에는 원래대로.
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

describe('0109 pending remove label (free, no gate, not wired)', () => {
  it('shows a second-press label only while the locked zone waits for confirm', () => {
    const { list } = setup();
    const rm = () => list.children[0].children[2];
    expect(rm().textContent).toBe('구역 풀기');
    list.children[0].children[1].click(); // 잠그기
    expect(rm().textContent).toBe('구역 풀기');
    rm().click(); // 첫 번째 누름 -> 확인 대기
    expect(rm().textContent).toBe('한 번 더 눌러 풀기');
    expect(rm().attrs['aria-label']).toBe('블록 · 7자 · 잠김 한 번 더 눌러 풀기');
    list.children[0].children[1].click(); // 다른 동작(잠금 풀기) -> 대기 해제
    expect(rm().textContent).toBe('구역 풀기');
    expect(rm().attrs['aria-label']).toBe('블록 · 7자 구역 풀기');
  });
});
