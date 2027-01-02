import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { expectProSwitchIntact } from '../helpers/pro-switch';

// 0117: 0116 빈 상태 안내(rp-zones-hint) CSS. 보조 톤 · [hidden] 숨김 · 0077 블록보다 앞 · 잠금 규칙 0.
const css = readFileSync('src/ui/styles.css', 'utf8');
const start = css.indexOf('/* 0117:');
const end = css.indexOf('/* 0111:', start);
const block = css.slice(start, end);

describe('0117 자유 구역 빈 상태 안내 스타일', () => {
  it('보조 톤 1줄 규칙과 [hidden] 숨김', () => {
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(start).toBeLessThan(css.indexOf('/* 0077 '));
    expect(block).toMatch(/\.rp-zones-hint \{[^}]*color: var\(--rp-muted\)/);
    expect(block).toMatch(/\.rp-zones-hint\[hidden\] \{ display: none; \}/);
  });
  it('잠금 규칙 0, Pro UI 꺼짐 유지', () => {
    expect(block).not.toMatch(/pointer-events: none|user-select: none|!important/);
    expectProSwitchIntact();
  });
});
