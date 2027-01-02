import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { expectProSwitchIntact } from '../helpers/pro-switch';

// 0101: 자유 구역 패널 CSS. 40px 터치 타깃 · keep-all · 행 flex-wrap, 0077 블록보다 앞, 게이트 0.
const css = readFileSync('src/ui/styles.css', 'utf8');
const start = css.indexOf('/* 0101:');
// 0106 (OBS-941-1): 0104 블록이 있으면 그 앞에서 자른다(없으면 0077 앞).
const end0104 = css.indexOf('/* 0104', start);
const block = css.slice(start, end0104 > -1 ? end0104 : css.indexOf('/* 0077 '));

describe('0101 자유 구역 패널 스타일', () => {
  it('summary·button 40px, keep-all, 행 flex-wrap', () => {
    expect(start).toBeGreaterThan(-1);
    expect(block).toMatch(/\.rp-zones summary \{[^}]*min-height: 40px/);
    expect(block).toMatch(/\.rp-zones button \{[^}]*min-height: 40px/);
    expect(block).toMatch(/\.rp-zones \{[^}]*word-break: keep-all/);
    expect(block).toMatch(/\.rp-zones-list li \{[^}]*flex-wrap: wrap/);
    expect(block).toMatch(/\.rp-zones-status:empty \{ display: none; \}/);
  });
  it('0100 클래스명과 일치, 잠금 규칙 0', () => {
    const panel = readFileSync('src/ui/zone-panel.ts', 'utf8');
    for (const c of ['rp-zones', 'rp-zones-status', 'rp-zones-list']) expect(panel).toContain(`'${c}'`);
    expect(block).not.toMatch(/pointer-events: none|user-select: none|display: none !important/);
    expectProSwitchIntact();
  });
});
