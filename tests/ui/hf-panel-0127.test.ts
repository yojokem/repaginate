import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createHfPanel, sameHf, HF_MESSAGES } from '../../src/ui/hf-panel';
import type { HeaderFooterPrefs } from '../../src/lib/rpage-io';

// 0127: 0112와 같은 최소 document 대역.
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
function parts(el: unknown): { head: Node0; foot: Node0; sel: Node0 } {
  const row = (el as Node0).children[1];
  const [head, foot, , sel] = row.children;
  return { head, foot, sel };
}

describe('0127 hf panel skips no-op change (free, no gate)', () => {
  it('sameHf treats empty and base as absent', () => {
    expect(sameHf(undefined, {})).toBe(true);
    expect(sameHf({ header: '머리' }, { header: '머리' })).toBe(true);
    expect(sameHf({ header: '머리' }, { header: '머리', numbering: 'n' })).toBe(false);
    expect(sameHf({ footerText: 'a' }, undefined)).toBe(false);
  });

  it('whitespace-only edit does not recompile or announce; real edit still does', () => {
    let hf: HeaderFooterPrefs | undefined = { header: '머리' };
    const setHf = vi.fn((n: HeaderFooterPrefs | undefined) => { hf = n; });
    const onStatus = vi.fn();
    const p = createHfPanel({ getHf: () => hf, setHf, onStatus });
    const { head, sel } = parts(p.el);
    head.value = '  머리  ';
    head.fire('change');
    expect(setHf).not.toHaveBeenCalled();
    expect(onStatus).not.toHaveBeenCalled();
    expect(head.value).toBe('머리');
    sel.value = 'n';
    sel.fire('change');
    expect(setHf).toHaveBeenCalledTimes(1);
    expect(hf).toEqual({ header: '머리', numbering: 'n' });
    expect(onStatus).toHaveBeenLastCalledWith(HF_MESSAGES.APPLIED);
  });
});
