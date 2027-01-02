import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { expectProSwitchIntact } from '../helpers/pro-switch';

// 0147: OBS-1065-2 모바일(<=640px) 찾기 패널 세로 점유. 0142 뒤·0117 앞 블록, 게이트 0.
const css = readFileSync('src/ui/styles.css', 'utf8');
const start = css.indexOf('/* 0147 ');
const block = css.slice(start, css.indexOf('/* 0117:'));

describe('0147 모바일 찾기 패널', () => {
  it('640px 이하에서만 붙어 따라오고 40vh 안에서 스크롤된다', () => {
    expect(css.indexOf('/* 0142:')).toBeGreaterThan(-1);
    expect(start).toBeGreaterThan(css.indexOf('/* 0142:'));
    expect(css.indexOf('/* 0117:')).toBeGreaterThan(start);
    expect(block).toMatch(/@media \(max-width: 640px\) \{[\s\S]*\.rp-find:not\(\[hidden\]\) \{ position: sticky; top: 0;[^}]*max-height: 40vh; overflow-y: auto;/);
    expect(block).toMatch(/background: var\(--rp-surface\)/);
  });
  it('데스크톱 규칙 불변, 터치 타깃 40px 유지, 잠금 규칙 0', () => {
    expect(css.slice(0, start)).toMatch(/\.rp-find-btn, \.rp-find-opt \{ min-height: 40px; \}/);
    expect(css.slice(0, start)).not.toMatch(/\.rp-find[^{]*\{[^}]*position: sticky/);
    expect(block).not.toMatch(/min-height|display: none|pointer-events: none|user-select: none|!important|url\(|@import/);
    expect(css.lastIndexOf('/* 0147 ')).toBe(start);
    expectProSwitchIntact();
  });
});
