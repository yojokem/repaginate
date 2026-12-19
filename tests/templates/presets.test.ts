import { describe, it, expect } from 'vitest';
import { buildTypstPreamble, COLUMN_GUTTER, PRESET_FONTS } from '../../src/templates/presets';

describe('buildTypstPreamble (#289 + #296 정합)', () => {
  it.each(['2col', 'outline', 'report'] as const)('%s: RepaginateSansKR/Mono 폰트를 쓴다 (#296)', (preset) => {
    const out = buildTypstPreamble(preset);
    expect(PRESET_FONTS).toEqual({ sans: 'RepaginateSansKR', mono: 'RepaginateMono' });
    expect(out).toContain('font: ("RepaginateSansKR",)');
    expect(out).toContain('font: ("RepaginateMono", "RepaginateSansKR")');
    expect(out).not.toContain('Pretendard');
    expect(out).not.toContain('Noto Sans KR');
    expect(out).not.toContain('JetBrains Mono');
    expect(out).toContain('lang: "ko"');
    expect(out).toContain('cjk-latin-spacing: auto');
    expect(out).toContain('#show heading: set block(sticky: true)');
  });

  it('2col: columns: 2 와 gutter: 7mm 를 쓴다 (#296)', () => {
    const out = buildTypstPreamble('2col');
    expect(COLUMN_GUTTER).toBe('7mm');
    expect(out).toContain('columns: 2');
    expect(out).toContain('#set columns(gutter: 7mm)');
    expect(out).not.toContain('gutter: 5mm');
    expect(out).toContain('justify: false');
  });

  it('outline: 단일 단 + 개조식 리스트 프리셋', () => {
    const out = buildTypstPreamble('outline');
    expect(out).not.toContain('#set columns(');
    expect(out).toContain('#set list(indent: 1em, spacing: 0.45em)');
    expect(out).toContain('justify: false');
  });

  it('report: A4 리포트 양쪽 정렬 + 쪽 번호', () => {
    const out = buildTypstPreamble('report');
    expect(out).toContain('numbering: "1 / 1"');
    expect(out).toContain('justify: true');
  });

  it('isPro=true 이면 하단 문구(footer)를 none으로 끈다', () => {
    expect(buildTypstPreamble('2col', false)).toContain('Typeset with Repaginate');
    expect(buildTypstPreamble('2col', true)).toContain('footer: none');
    expect(buildTypstPreamble('2col', true)).not.toContain('Typeset with Repaginate');
  });
});
