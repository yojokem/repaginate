import { describe, it, expect } from 'vitest';
import { markdownToTypst } from '../../src/core/transpile';
import { paragraphsToMarkdown } from '../../src/lib/doc-import/hwp5-bodytext';

const shown = (t: string) => t.replace(/\\(.)/g, '$1');
const viaHwp = (src: string) => markdownToTypst(paragraphsToMarkdown([src]));

describe('0013d 371 §3: HWP 줄 중간 인라인 기호 원문 유지', () => {
  for (const src of ['본문 *a* 끝', '굵게 **b** 끝', '_x_ 그대로', '코드 `c` 없음', '링크 [l](https://a.b) 아님', '* 머리별', '***', 'a\\*b', '[\\]`*']) {
    it(`원문 ${JSON.stringify(src)} → 보이는 글자 동일, 변환 0`, () => {
      const out = viaHwp(src);
      expect(out).not.toMatch(/#emph|#strong|#link|\u0000/);
      expect(out).not.toMatch(/(^|[^\\])`/);
      expect(shown(out)).toBe(src);
    });
  }
});

describe('0013d: 마크다운 경로 회귀 없음', () => {
  it('이스케이프된 백틱은 코드 스팬을 열지 않는다', () => {
    expect(shown(markdownToTypst('a \\`b\\` c'))).toBe('a `b` c');
  });
  it('일반 코드 스팬·링크·강조는 그대로', () => {
    expect(markdownToTypst('x `a\\*b` y')).toContain('`a\\*b`');
    expect(markdownToTypst('[l](https://a.b)')).toBe('#link("https://a.b")[l]');
    expect(markdownToTypst('**b** *e*')).toContain('#strong[b]');
  });
  it('\\\\ 뒤 링크는 링크로 유지(짝수 백슬래시)', () => {
    expect(markdownToTypst('\\\\[l](https://a.b)')).toContain('#link("https://a.b")[l]');
  });
  it('\\[ 는 링크를 열지 않는다', () => {
    const out = markdownToTypst('\\[l](https://a.b)');
    expect(out).not.toContain('#link');
  });
  it('LOW-371-2: 라벨 안 \\* · \\] 소비', () => {
    expect(markdownToTypst('[a\\*b](https://a.b)')).toBe('#link("https://a.b")[a\\*b]');
    expect(markdownToTypst('[a\\]b](https://a.b)')).toBe('#link("https://a.b")[a\\]b]');
  });
});
