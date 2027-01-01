import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createZoneController, createZonePanel, ZONE_MESSAGES } from '../../src/ui/zone-panel';

// 0120: 상태줄 aria-atomic=true (문장 전체 낭독). 자식 순서·문구 무수정. 무료 · 게이트 0 · 저장 0.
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

describe('0120 zone panel status aria-atomic (free, no gate)', () => {
  it('status line is polite and atomic; child order unchanged', () => {
    const ctl = createZoneController(undefined, () => 't1');
    const p = createZonePanel(ctl, { getSelection: () => ({ start: 0, end: 5 }), textLength: () => 40, onStatus: () => {} });
    const kids = (p.el as unknown as N).children;
    expect(kids.map((k) => k.tag)).toEqual(['summary', 'button', 'p', 'ul', 'p']);
    const status = kids[2];
    expect(status.className).toBe('rp-zones-status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.getAttribute('aria-atomic')).toBe('true');
    kids[1].click();
    expect(status.textContent).toBe(ZONE_MESSAGES.ADDED);
    expect(status.getAttribute('aria-atomic')).toBe('true');
  });
});
