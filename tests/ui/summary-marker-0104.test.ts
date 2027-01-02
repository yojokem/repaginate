import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { expectProSwitchIntact } from '../helpers/pro-switch';

// 0104: OBS-933-1 summary 펼침 표시 복원 + OBS-937-1 서식 막대 눌림 방지. 0077 블록보다 앞, 게이트 0.
const css = readFileSync('src/ui/styles.css', 'utf8');
const start = css.indexOf('/* 0104 ');
const block = css.slice(start, css.indexOf('/* 0077 '));

describe('0104 summary 마커 · 서식 막대', () => {
  it('닫힘/펼침 표시가 history·zones 둘 다에 있다', () => {
    expect(start).toBeGreaterThan(-1);
    expect(block).toMatch(/\.rp-history summary::before, \.rp-zones summary::before \{ content: "\\25B8";/);
    expect(block).toMatch(/\.rp-history\[open\] > summary::before, \.rp-zones\[open\] > summary::before \{ content: "\\25BE"; \}/);
    expect(block).toMatch(/summary::-webkit-details-marker \{ display: none; \}/);
  });
  it('서식 막대는 줄어들지 않는다, 잠금 규칙 0', () => {
    expect(block).toMatch(/\.rp-format-bar \{ flex-shrink: 0; \}/);
    expect(block).not.toMatch(/pointer-events: none|user-select: none|!important|url\(|@import/);
    expect(css.lastIndexOf('/* 0104 ')).toBe(start);
    expectProSwitchIntact();
  });
});
