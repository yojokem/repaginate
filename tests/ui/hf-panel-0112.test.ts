import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHfPanel, hfFromChoice, HF_MESSAGES } from '../../src/ui/hf-panel';
import { buildTypstPreamble } from '../../src/templates/presets';
import type { HeaderFooterPrefs } from '../../src/lib/rpage-io';

// 0112: deps 0이라 최소 document 대역(0100 동형)을 쓴다.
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

describe('0112 hf panel (free)', () => {
  it('maps choices to HeaderFooterPrefs and sanitizes text', () => {
    expect(hfFromChoice('', '', 'base')).toBeUndefined();
    expect(hfFromChoice('  보고서\n초안 ', '', 'base')).toEqual({ header: '보고서 초안' });
    expect(hfFromChoice('', '회사', 'n')).toEqual({ footerText: '회사', numbering: 'n' });
    expect(hfFromChoice('', '', 'off')).toEqual({ numbering: 'off' });
    expect(hfFromChoice('x'.repeat(80), '', 'bogus')).toEqual({ header: 'x'.repeat(60) });
  });

  it('applies on change and resets to base', () => {
    let hf: HeaderFooterPrefs | undefined;
    const onStatus = vi.fn();
    const p = createHfPanel({ getHf: () => hf, setHf: (n) => { hf = n; }, onStatus });
    const { head, foot, sel } = parts(p.el);
    expect(head.maxLength).toBe(60);
    head.value = '머리';
    head.fire('change');
    sel.value = 'off';
    sel.fire('change');
    expect(hf).toEqual({ header: '머리', numbering: 'off' });
    expect(onStatus).toHaveBeenLastCalledWith(HF_MESSAGES.APPLIED);
    head.value = '';
    head.fire('change');
    sel.value = 'base';
    sel.fire('change');
    expect(hf).toBeUndefined();
    expect(onStatus).toHaveBeenLastCalledWith(HF_MESSAGES.RESET);
    expect(foot.value).toBe('');
  });

  it('refresh shows current fileHf', () => {
    let hf: HeaderFooterPrefs | undefined = { footerText: '바닥', numbering: 'n' };
    const p = createHfPanel({ getHf: () => hf, setHf: (n) => { hf = n; }, onStatus: () => {} });
    const { foot, sel } = parts(p.el);
    expect(foot.value).toBe('바닥');
    expect(sel.value).toBe('n');
    hf = undefined;
    p.refresh();
    expect(foot.value).toBe('');
  });

  it('free path renders hf and keeps the Typeset footer', () => {
    const pre = buildTypstPreamble('outline', false, undefined, { header: '머리', numbering: 'off' });
    expect(pre).toContain('"머리"');
    expect(pre).toContain('numbering: none');
    expect(pre).toContain('Typeset with Repaginate');
  });

  it('is wired in app.ts with no gate and no storage', () => {
    const app = readFileSync('src/ui/app.ts', 'utf8');
    expect(app).toMatch(/editorCol\.append\(hfPanel\.el\)/);
    expect(app).toMatch(/hfPanel\.refresh\(\)/);
    const src = readFileSync('src/ui/hf-panel.ts', 'utf8');
    expect(src).not.toMatch(/isPro|ENABLE_PRO_UI|localStorage|indexedDB|innerHTML|fetch\(/);
  });
});
