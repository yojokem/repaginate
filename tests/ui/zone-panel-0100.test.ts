import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { createZoneController, createZonePanel, zoneRowText, ZONE_MESSAGES } from '../../src/ui/zone-panel';

// 0100: 자유 구역 패널 DOM 클릭 경로(구역 만들기 · 잠그기 · 잠금 풀기 · 구역 풀기). deps 0이라 최소 document 대역을 쓴다.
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

describe('0100 zone panel DOM (free, no gate, not wired)', () => {
  it('add, lock, unlock, remove through buttons; aria-label and aria-live', () => {
    let i = 0;
    const ctl = createZoneController(undefined, () => `t${++i}`);
    const said: string[] = [];
    let sel = { start: 3, end: 3 };
    const p = createZonePanel(ctl, { getSelection: () => sel, textLength: () => 50, onStatus: (m) => said.push(m) });
    p.refresh();
    const el = p.el as unknown as Node0;
    const [summary, addBtn, status, list] = el.children;
    expect(summary.textContent).toBe('자유 구역');
    expect(status.attrs['aria-live']).toBe('polite');
    addBtn.click();
    expect(said.at(-1)).toBe(ZONE_MESSAGES.NO_SELECTION);
    expect(list.children.length).toBe(0);
    sel = { start: 5, end: 15 };
    addBtn.click();
    expect(status.textContent).toBe(ZONE_MESSAGES.ADDED);
    expect(list.children.length).toBe(1);
    const [text, lockBtn, rmBtn] = list.children[0].children;
    expect(text.textContent).toBe('블록 · 10자');
    expect(lockBtn.attrs['aria-label']).toBe('블록 · 10자 잠그기');
    lockBtn.click();
    expect(said.at(-1)).toBe(ZONE_MESSAGES.LOCKED);
    expect(ctl.guard({ start: 6, end: 7 })).toBe(ZONE_MESSAGES.BLOCKED);
    expect(list.children[0].children[0].textContent).toBe('블록 · 10자 · 잠김');
    list.children[0].children[1].click();
    expect(said.at(-1)).toBe(ZONE_MESSAGES.UNLOCKED);
    expect(rmBtn.attrs['aria-label']).toBe('블록 · 10자 구역 풀기');
    list.children[0].children[2].click();
    expect(said.at(-1)).toBe(ZONE_MESSAGES.REMOVED);
    expect(list.children.length).toBe(0);
  });

  it('row text uses label and kind; source has no gate, network or innerHTML', () => {
    expect(zoneRowText({ id: 'a', kind: 'callout', range: { start: 0, end: 4 }, label: '요약', locked: true })).toBe('요약 · 강조 · 4자 · 잠김');
    const src = readFileSync('src/ui/zone-panel.ts', 'utf8');
    expect(src).not.toMatch(/isPro|resolveFeatureGate|ENABLE_PRO_UI|fetch\(|localStorage|innerHTML/);
  });
});
