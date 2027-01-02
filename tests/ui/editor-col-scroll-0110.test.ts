import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { expectProSwitchIntact } from '../helpers/pro-switch';

// 0110: OBS-953-1 모바일(<=1023px) 편집 열 스크롤. 0104 뒤·0077 앞 블록, 게이트 0.
const css = readFileSync('src/ui/styles.css', 'utf8');
const start = css.indexOf('/* 0110 ');
const block = css.slice(start, css.indexOf('/* 0077 '));

describe('0110 편집 열 스크롤', () => {
  it('1023px 이하에서만 편집 열이 스크롤되고 패널·편집창이 눌리지 않는다', () => {
    expect(start).toBeGreaterThan(-1);
    expect(block).toMatch(/@media \(max-width: 1023px\) \{[\s\S]*\.rp-editor-col \{ overflow-y: auto; \}/);
    expect(block).toMatch(/\.rp-editor-col \.rp-editor \{ min-height: 96px; \}/);
    expect(block).toMatch(/\.rp-history, \.rp-zones \{ flex-shrink: 0; \}/);
  });
  it('데스크톱 규칙은 그대로, 잠금 규칙 0', () => {
    expect(css.slice(0, start)).not.toMatch(/\.rp-editor-col \{[^}]*overflow-y: auto/);
    expect(block).not.toMatch(/pointer-events: none|user-select: none|!important|url\(|@import/);
    expect(css.lastIndexOf('/* 0110 ')).toBe(start);
    expectProSwitchIntact();
  });
});
