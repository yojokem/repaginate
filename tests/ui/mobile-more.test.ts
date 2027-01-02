import { describe, expect, it } from 'vitest';
import { createMobileMore } from '../../src/ui/mobile-more';

type N = any;
const make = (): N => {
  const n: N = { attrs: {}, on: {}, setAttribute: (k: string, v: string) => { n.attrs[k] = v; }, addEventListener: (k: string, f: (e: unknown) => void) => { n.on[k] = f; }, focus: () => {} };
  return n;
};
const hit = (inDetails: boolean, button: N = {}) => ({ target: { closest: () => Object.assign(button, { closest: (sel: string) => (inDetails && sel.includes('[data-disclosure]') ? {} : null) }) } });

describe('1286 모바일 ⋯ 더보기', () => {
  it('누르면 펼치고, 동작 버튼·Esc로 접고, 펼침 패널 안 버튼은 유지한다', () => {
    const header = make();
    const btn = createMobileMore({ createElement: make } as unknown as Document, header) as unknown as N;
    expect(header.attrs['data-more']).toBe('closed');
    btn.on.click();
    expect([header.attrs['data-more'], btn.attrs['aria-expanded']]).toEqual(['open', 'true']);
    header.on.click(hit(true));
    expect(header.attrs['data-more']).toBe('open');
    header.on.click(hit(false));
    expect(header.attrs['data-more']).toBe('closed');
    btn.on.click();
    header.on.keydown({ key: 'Escape' });
    expect(header.attrs['data-more']).toBe('closed');
  });
});
