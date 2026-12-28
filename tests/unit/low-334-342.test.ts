import { describe, it, expect } from 'vitest';
import { extractOutline } from '../../src/core/outline';
import { buildSummaryCard, typstString } from '../../src/core/summary-card';

const t = (md: string) => extractOutline(md).map((x) => x.text);

describe('LOW-334-1 사용자 영역 문자 보존', () => {
  it('입력의 U+E000대 문자는 그대로', () => {
    expect(t('# x\uE03Cy')).toEqual(['x\uE03Cy']);
    expect(t('# \uE000\uE07F\uE02A')).toEqual(['\uE000\uE07F\uE02A']);
  });
  it('이스케이프는 여전히 글자로, 강조는 제거', () => {
    expect(t('# \\*a\\* **b** \\<c\\>')).toEqual(['*a* b <c>']);
    expect(t('# \uE000 \\* \uE001 \\_5')).toEqual(['\uE000 * \uE001 _5']);
    expect(t('# \\*\\*\\[x\\](y)')).toEqual(['**[x](y)']);
  });
  it('보호 표식이 링크·태그·강조 안에 있어도 원자적', () => {
    expect(t('# [a\\]b](u\\)v) <i\\*> *c\\*d*')).toEqual(['a]b c*d']);
  });
});

describe('LOW-334-2 제목 상한에서 서로게이트 보존', () => {
  it('512 경계의 이모지 앞쪽 반쪽은 버림', () => {
    const [x] = extractOutline('# ' + 'a'.repeat(511) + '😀😀');
    expect(x.text).toBe('a'.repeat(511));
    expect(/[\ud800-\udfff]/.test(x.text)).toBe(false);
  });
  it('경계가 짝 사이가 아니면 그대로 512', () => {
    const [x] = extractOutline('# ' + 'a'.repeat(510) + '😀😀');
    expect(x.text).toBe('a'.repeat(510) + '😀');
  });
});

describe('LOW-342-3 부모 없는 들여쓰기 0', () => {
  it('첫 항목이 깊어도 들여쓰지 않음', () => {
    const c = buildSummaryCard('### a\n# T\n## b\n### c');
    expect(c.typst).toContain('- #"a"\n- #"b"\n  - #"c"');
  });
  it('단계 건너뛰기는 +1까지만', () => {
    const c = buildSummaryCard('# T\n## a\n### b\n## c');
    expect(c.typst).toContain('- #"a"\n  - #"b"\n- #"c"');
    const d = buildSummaryCard('# T\n# U\n### v');
    expect(d.typst).toContain('- #"U"\n  - #"v"');
  });
});

describe('LOW-342-4 양방향 제어 문자 제거', () => {
  it('U+202E 등 제거', () => {
    expect(typstString('a\u202Eb\u2066c\u200Fd\u061Ce')).toBe('"abcde"');
    expect(buildSummaryCard('# \u202Etxt.exe\n## \u2067x').typst).not.toMatch(/[\u202a-\u202e\u2066-\u2069]/);
  });
});
