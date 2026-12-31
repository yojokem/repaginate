import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/ui/styles.css', 'utf8');
const block = css.slice(css.indexOf('/* 0077 '));

describe('0077 저장 안내 모바일 잘림 0 (793)', () => {
  it('640px 이하에서 푸터 줄바꿈 + 안내 첫 줄 전체 폭 + 줄바꿈 허용', () => {
    expect(block).toMatch(/@media \(max-width: 640px\)/);
    expect(block).toMatch(/\.rp-footer \{[^}]*flex-wrap: wrap;/);
    expect(block).toMatch(/\.rp-save-hint \{[^}]*order: -1;[^}]*flex: 1 0 100%;[^}]*text-overflow: clip;[^}]*white-space: normal;/);
  });
  it('0069 데스크톱 1줄 규칙과 0073 카운터 nowrap은 그대로', () => {
    expect(css).toMatch(/\.rp-save-hint \{ flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;/);
    expect(css).toMatch(/\.rp-footer > \.rp-byte-counter \{ flex: 0 0 auto; white-space: nowrap;/);
    expect(block).not.toMatch(/rp-byte-counter|min-height/);
  });
});
