import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createMobileTabs } from '../../src/ui/mobile-tabs';

type Node = { attrs: Record<string, string>; textContent: string; children: Node[]; click?: () => void };
const make = (): Node => {
  const n: Node = { attrs: {}, textContent: '', children: [] };
  return Object.assign(n, {
    setAttribute: (k: string, v: string) => { n.attrs[k] = v; },
    appendChild: (c: Node) => { n.children.push(c); },
    addEventListener: (_: string, fn: () => void) => { n.click = fn; },
  });
};
const doc = { createElement: make } as unknown as Document;

describe('축6 모바일 하단 탭', () => {
  it('탭 3개, 기본은 편집, 누르면 shell 상태와 aria-pressed가 바뀐다', () => {
    const shell = make();
    const picked: string[] = [];
    const nav = createMobileTabs(doc, shell as unknown as HTMLElement, (x) => picked.push(x)) as unknown as Node;
    expect(nav.children.map((b) => b.textContent)).toEqual(['편집', '미리보기', '구역']);
    expect(shell.attrs['data-rp-tab']).toBe('edit');
    nav.children[2].click!();
    expect(shell.attrs['data-rp-tab']).toBe('zones');
    expect(nav.children.map((b) => b.attrs['aria-pressed'])).toEqual(['false', 'false', 'true']);
    expect(picked).toEqual(['edit', 'zones']);
  });
  it('641px 이상에서는 탭이 숨고, 앱에 연결돼 있다', () => {
    const css = readFileSync('src/ui/styles.css', 'utf8');
    expect(css).toContain('.rp-tabs { display: none; }');
    expect(readFileSync('src/ui/app.ts', 'utf8')).toContain('createMobileTabs(document, shell');
  });
});
