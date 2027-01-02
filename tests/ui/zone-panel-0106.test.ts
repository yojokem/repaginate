import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { createZoneController, createZonePanel } from '../../src/ui/zone-panel';
import { expectProSwitchIntact } from '../helpers/pro-switch';

// 0106: 자유 구역 패널 접근성 마감. 잠그기 버튼 aria-pressed · 목록 이름 · 다시 그려도 포커스 유지(행이 사라지면 추가 버튼). 무료 · 게이트 0.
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
  click() { doc.activeElement = this; (this.h.click ?? []).forEach((f) => f()); }
  focus() { doc.activeElement = this; }
  contains(n: N): boolean { return n === this || this.children.some((c) => c.contains(n)); }
  querySelectorAll(tag: string): N[] { return this.children.flatMap((c) => [...(c.tag === tag ? [c] : []), ...c.querySelectorAll(tag)]); }
}
const doc: { activeElement: N | null; createElement(t: string): N } = { activeElement: null, createElement: (t) => new N(t) };
const g = globalThis as { document?: unknown };
let prev: unknown;
beforeAll(() => { prev = g.document; g.document = doc; });
afterAll(() => { g.document = prev; });

function setup() {
  let i = 0;
  const ctl = createZoneController(undefined, () => `t${++i}`);
  const p = createZonePanel(ctl, { getSelection: () => ({ start: 2, end: 9 }), textLength: () => 40, onStatus: () => {} });
  const [, addBtn, , list] = (p.el as unknown as N).children;
  addBtn.click();
  return { addBtn, list };
}

describe('0106 zone panel a11y (free, no gate)', () => {
  it('lock button aria-pressed and list label', () => {
    const { list } = setup();
    expect(list.attrs['aria-label']).toBe('자유 구역 목록');
    expect(list.children[0].children[1].attrs['aria-pressed']).toBe('false');
    list.children[0].children[1].click();
    expect(list.children[0].children[1].attrs['aria-pressed']).toBe('true');
  });
  it('focus stays on the new lock button after redraw; moves to add button when row goes', () => {
    const { addBtn, list } = setup();
    const old = list.children[0].children[1];
    old.click();
    const now = list.children[0].children[1];
    expect(now).not.toBe(old);
    expect(doc.activeElement).toBe(now);
    list.children[0].children[1].click(); // 잠금 풀기
    list.children[0].children[2].click(); // 구역 풀기 (잠기지 않음 -> 한 번)
    expect(list.children.length).toBe(0);
    expect(doc.activeElement).toBe(addBtn);
  });
  it('no gate, no storage, no innerHTML in 0106 lines', () => {
    const src = readFileSync('src/ui/zone-panel.ts', 'utf8');
    const lines = src.split('\n').filter((l) => /0106|data-zone-key|focusKey/.test(l)).join('\n');
    expect(lines).not.toMatch(/isPro|gate\.|fetch\(|localStorage|innerHTML/);
    expectProSwitchIntact();
  });
});
