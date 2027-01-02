import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createHfPanel, HF_MESSAGES } from '../../src/ui/hf-panel';
import type { HeaderFooterPrefs } from '../../src/lib/rpage-io';

// 0167: 0112·0127과 같은 최소 document 대역 
class Node0 {
  children: Node0[] = [];
  textContent = '';
  className = '';
  type = '';
  value = '';
  maxLength = -1;
  placeholder = '';
  autocomplete = '';
  open = false;
  attrs: Record<string, string> = {};
  private handlers: Record<string, Array<() => void>> = {};
  constructor(public tag: string) {}
  append(...n: Node0[]) { this.children.push(...n); }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  addEventListener(t: string, f: () => void) { (this.handlers[t] ??= []).push(f); }
  fire(t: string) { (this.handlers[t] ?? []).forEach((f) => f()); }
}
const g = globalThis as { document?: unknown };
let prev: unknown;
beforeAll(() => { prev = g.document; g.document = { createElement: (t: string) => new Node0(t) }; });
afterAll(() => { g.document = prev; });
function parts(el: unknown): { head: Node0; foot: Node0; sel: Node0; btn: Node0 } {
  const row = (el as Node0).children[1];
  const [head, foot, , sel, btn] = row.children;
  return { head, foot, sel, btn };
}

describe('0167 hf panel one-tap reset (free, no gate)', () => {
  it('reset button is a 40px button labelled 기본으로', () => {
    const p = createHfPanel({ getHf: () => undefined, setHf: () => {}, onStatus: () => {} });
    const { btn } = parts(p.el);
    expect(btn.tag).toBe('button');
    expect(btn.type).toBe('button');
    expect(btn.textContent).toBe('기본으로');
    expect(btn.attrs.style).toContain('min-height:40px');
  });

  it('clears all three fields in one tap and announces reset', () => {
    let hf: HeaderFooterPrefs | undefined = { header: '머리', footerText: '발', numbering: 'off' };
    const setHf = vi.fn((n: HeaderFooterPrefs | undefined) => { hf = n; });
    const onStatus = vi.fn();
    const p = createHfPanel({ getHf: () => hf, setHf, onStatus });
    const { head, foot, sel, btn } = parts(p.el);
    btn.fire('click');
    expect(setHf).toHaveBeenCalledTimes(1);
    expect(hf).toBeUndefined();
    expect(head.value).toBe('');
    expect(foot.value).toBe('');
    expect(sel.value).toBe('base');
    expect(onStatus).toHaveBeenLastCalledWith(HF_MESSAGES.RESET);
  });

  it('already default: no recompile, no announcement', () => {
    const setHf = vi.fn();
    const onStatus = vi.fn();
    const p = createHfPanel({ getHf: () => undefined, setHf, onStatus });
    parts(p.el).btn.fire('click');
    expect(setHf).not.toHaveBeenCalled();
    expect(onStatus).not.toHaveBeenCalled();
  });
});
