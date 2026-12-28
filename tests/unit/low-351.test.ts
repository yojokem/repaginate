import { describe, it, expect } from 'vitest';
import { markdownToTypst } from '../../src/core/transpile';
import { escapeLine, paragraphsToMarkdown } from '../../src/lib/doc-import/hwp5-bodytext';
import { DocImportSecurityError } from '../../src/lib/doc-import/types';

// Typst 본문 이스케이프 1단을 풀어 "화면에 보이는 글자"로 근사한다(측정용).
const shown = (t: string) => t.replace(/\\(.)/g, '$1');

describe('0013 LOW-351-1: 줄 중간 CommonMark 이스케이프 일관 소비', () => {
  it('\\*강조\\* 는 양쪽 모두 소비되어 *강조* 로 보인다(강조 아님)', () => {
    const out = markdownToTypst('\\*강조\\*');
    expect(out).not.toContain('#emph');
    expect(shown(out)).toBe('*강조*');
  });
  it('본문 중간 \\# 은 # 로 보인다', () => {
    expect(shown(markdownToTypst('본문 \\# 줄중간'))).toBe('본문 # 줄중간');
  });
  it('\\\\ 는 백슬래시 1자, 영숫자 앞 백슬래시는 그대로', () => {
    expect(shown(markdownToTypst('a \\\\ b'))).toBe('a \\ b');
    expect(shown(markdownToTypst('C:\\dir'))).toBe('C:\\dir');
  });
  it('인라인 코드 안 백슬래시는 소비하지 않는다', () => {
    expect(markdownToTypst('x `a\\*b` y')).toContain('`a\\*b`');
  });
  it('링크 URL 경로는 영향 없음(%5C 인코딩 유지)', () => {
    expect(markdownToTypst('[l](https://a.b/\\_x)')).toContain('#link("https://a.b/%5C_x")');
  });
  it('NUL 자리표시자 누출 0', () => {
    expect(markdownToTypst('\\[\\]\\`\\~ **\\*굵게\\***')).not.toMatch(/\u0000/);
  });
});

describe('0013 LOW-351-1 짝: HWP 원문 백슬래시 개수 보존', () => {
  for (const src of ['a\\*b', 'C:\\Windows\\system', '\\\\', '\\#머리', '끝\\']) {
    it(`원문 ${JSON.stringify(src)} → 보이는 글자 동일`, () => {
      expect(shown(markdownToTypst(paragraphsToMarkdown([src])))).toBe(src);
    });
  }
  it('기존 351 기대값 유지', () => {
    expect(escapeLine('\\')).toBe('\\\\');
    expect(escapeLine('\\\\')).toBe('\\\\\\\\');
    expect(escapeLine('\\newpage')).toBe('\\\\newpage');
  });
});

describe('0013 LOW-351-2: cause 보존', () => {
  it('cause는 비열거 속성, 메시지·코드는 그대로', () => {
    const inner = new RangeError('x');
    const e = new DocImportSecurityError('INPUT_TOO_LARGE', 'S-2', inner);
    expect((e as Error & { cause?: unknown }).cause).toBe(inner);
    expect(Object.keys(e)).not.toContain('cause');
    expect(e.message).toBe('INPUT_TOO_LARGE');
    expect('cause' in new DocImportSecurityError('INPUT_TOO_LARGE', 'S-2')).toBe(false);
  });
});
