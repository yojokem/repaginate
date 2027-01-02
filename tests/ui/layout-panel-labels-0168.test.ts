import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createLayoutPanel } from '../../src/ui/layout-panel';

// 0168: 여백·글자 패널 라벨이 <label for>로 해당 <select>와 연결되는지 확인(접근성 보완).
class N {
  children: N[] = [];
  textContent = '';
  className = '';
  value = '';
  id = '';
  attrs: Record<string, string> = {};
  private h: Record<string, Array<() => void>> = {};
  constructor(public tag: string) {}
  append(...n: N[]) { this.children.push(...n); }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  addEventListener(t: string, f: () => void) { (this.h[t] ??= []).push(f); }
  fire(t: string) { (this.h[t] ?? []).forEach((f) => f()); }
}
const doc = { createElement: (t: string) => new N(t) };
const g = globalThis as { document?: unknown };
let prev: unknown;
beforeAll(() => { prev = g.document; g.document = doc; });
afterAll(() => { g.document = prev; });

describe('0168 layout panel label-select association (free, no gate)', () => {
  it('each visible label is a <label> wired to its <select> by id', () => {
    let lp: { marginMm: 12 | 15 | 20; fontPt: 9.5 | 10 | 10.5 } | undefined;
    const p = createLayoutPanel({ getLayout: () => lp, setLayout: (n) => { lp = n; }, onStatus: () => {} });
    const [, row] = (p.el as unknown as N).children;
    const [marginLabel, marginSel, fontLabel, fontSel] = row.children;

    expect(marginLabel.tag).toBe('label');
    expect(fontLabel.tag).toBe('label');
    expect(marginLabel.textContent).toBe('여백');
    expect(fontLabel.textContent).toBe('글자');

    expect(marginSel.id).toBeTruthy();
    expect(fontSel.id).toBeTruthy();
    expect(marginSel.id).not.toBe(fontSel.id);

    expect(marginLabel.attrs.for).toBe(marginSel.id);
    expect(fontLabel.attrs.for).toBe(fontSel.id);

    // aria-label은 기존대로 유지(스크린리더 회귀 0)
    expect(marginSel.attrs['aria-label']).toBe('여백');
    expect(fontSel.attrs['aria-label']).toBe('글자 크기');
  });
});
