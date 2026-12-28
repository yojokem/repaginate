import { describe, it, expect } from 'vitest';
import { buildSummaryCard, typstString, CARD_MAX_ITEMS, CARD_FALLBACK_TITLE } from '../../src/core/summary-card';

describe('buildSummaryCard', () => {
  it('첫 H1 = 제목, H2·H3만 목록(H4+ 제외), 들여쓰기 유지', () => {
    const c = buildSummaryCard('# 보고서\n## 배경\n### 세부\n#### 너무 깊음\n## 결론');
    expect(c.title).toBe('보고서');
    expect(c.items.map((x) => x.text)).toEqual(['배경', '세부', '결론']);
    expect(c.typst).toContain('- #"배경"\n  - #"세부"\n- #"결론"');
    expect(c.typst).not.toContain('너무 깊음');
  });
  it('H1 없으면 대체 제목, 빈 문서는 목록 없음', () => {
    expect(buildSummaryCard('## a').title).toBe(CARD_FALLBACK_TITLE);
    const e = buildSummaryCard('');
    expect(e.items).toHaveLength(0);
    expect(e.typst).not.toMatch(/^- /m);
  });
  it('주입 차단: 모든 텍스트는 문자열 리터럴', () => {
    const c = buildSummaryCard('# #import "x": *\n## 1. = [a] "q" \\ // c');
    expect(c.typst).toContain('#text(size: 18pt, weight: "bold", "#import \\"x\\": *")');
    expect(c.typst).toContain('- #"1. = [a] \\"q\\" \\\\ // c"');
    expect(typstString('a\u0001b\nc')).toBe('"ab\\nc"');
  });
  it('코드 펜스 안 제목 무시(extractOutline 재사용)', () => {
    expect(buildSummaryCard('# t\n```\n## 아님\n```\n## 맞음').items.map((x) => x.text)).toEqual(['맞음']);
  });
  it('상한 초과 시 잘림 + "외 N개" + 2단', () => {
    const md = '# t\n' + Array.from({ length: 30 }, (_, i) => `## s${i}`).join('\n');
    const c = buildSummaryCard(md);
    expect(c.items).toHaveLength(CARD_MAX_ITEMS);
    expect(c.truncated).toBe(true);
    expect(c.typst).toContain('#"… 외 6개"');
    expect(c.typst).toContain('#columns(2, gutter: 7mm)[');
  });
  it('긴 제목은 120자에서 … 처리, Pro는 하단 표기 없음, 결정적', () => {
    const md = `# ${'가'.repeat(200)}\n## a`;
    const c = buildSummaryCard(md, true);
    expect(Array.from(c.title)).toHaveLength(120);
    expect(c.title.endsWith('…')).toBe(true);
    expect(c.typst).toContain('footer: none');
    expect(buildSummaryCard(md, true).typst).toBe(c.typst);
    expect(buildSummaryCard(md).typst).toContain('Typeset with Repaginate');
  });
});
