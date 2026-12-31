import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/ui/styles.css', 'utf8');
// 0081 LOW-837-1: 0080 블록 끝(다음 '/* 00' 주석 또는 파일 끝)까지만 자른다. 뒤 패치의 flex 규칙에 거짓 실패하지 않게.
const start = css.indexOf('/* 0080 ');
const next = css.indexOf('/* 00', start + 1);
const block = css.slice(start, next === -1 ? undefined : next);

describe('0080 상태 문구 모바일 잘림 0 (826)', () => {
  it('640px 이하에서 상태 문구 줄바꿈 허용 + 말줄임 0', () => {
    expect(block).toMatch(/@media \(max-width: 640px\)/);
    expect(block).toMatch(/\.rp-footer > span\[role="status"\] \{[^}]*text-overflow: clip;[^}]*white-space: normal;[^}]*word-break: keep-all;/);
  });
  it('0068 데스크톱·기본 규칙, 0077 안내 규칙, 0073 카운터 nowrap은 그대로', () => {
    expect(css).toMatch(/\.rp-footer > span\[role="status"\] \{ flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; \}/);
    expect(css).toMatch(/\.rp-save-hint \{ order: -1; flex: 1 0 100%;/);
    expect(css).toMatch(/\.rp-footer > \.rp-byte-counter \{ flex: 0 0 auto; white-space: nowrap;/);
    expect(block).not.toMatch(/rp-byte-counter|rp-save-hint|flex:/);
  });
});
