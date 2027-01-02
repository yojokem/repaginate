import { describe, it, expect } from 'vitest';
import { markdownToTypst } from '../../src/core/transpile';

// LOW-978-1·978-2 (1245-클로드B 후속): 각주 안 인라인 코드·짝 맞는 대괄호·안쪽 각주.
describe('LOW-978 각주 안쪽 규칙', () => {
  it('각주 안 인라인 코드가 있어도 각주가 열린다(978-1)', () => {
    expect(markdownToTypst('^[**굵게** 와 `#code`]')).toBe('#footnote[#strong[굵게] 와 `#code`]');
    expect(markdownToTypst('^[x `]` y]')).toBe('#footnote[x `]` y]');
  });
  it('코드 스팬 안의 ^[ 는 각주를 열지 않는다', () => {
    expect(markdownToTypst('`^[x]` y')).toBe('`^[x]` y');
  });
  it('안쪽 각주는 중첩하지 않고 글자 그대로, 바깥 각주는 끝까지 닫힌다(978-2)', () => {
    expect(markdownToTypst('^[b ^[c]]')).toBe('#footnote[b ^\\[c\\]]');
  });
  it('각주 안 링크는 허용 스킴만 링크가 되고 javascript: 는 링크 0', () => {
    expect(markdownToTypst('^[see [a](https://e.com)]')).toBe('#footnote[see #link("https://e.com")[a]]');
    expect(markdownToTypst('^[[x](javascript:alert(1))]')).not.toContain('#link');
  });
  it('기존 동작 유지: 이스케이프·빈 각주·여러 각주·Typst 주입 차단', () => {
    expect(markdownToTypst('\\^[no]')).toBe('\\^\\[no\\]');
    expect(markdownToTypst('^[]')).toBe('^\\[\\]');
    expect(markdownToTypst('x^[y]z^[w]')).toBe('x#footnote[y]z#footnote[w]');
    expect(markdownToTypst('가^[#eval("1") // x] 나')).toBe('가#footnote[\\#eval("1") \\/\\/ x] 나');
    expect(markdownToTypst('^[a\\]b]')).toBe('#footnote[a\\]b]');
  });
  it('퍼즈 5,000건: 허용 함수 밖 이스케이프 안 된 # 0, NUL 0 (백틱 밖)', () => {
    const chars = ['a', 'b', '^', '[', ']', '\\', '#', '*', '_', '$', '(', ')', '/', ' ', '`', '[x](', 'x:)'];
    let seed = 978;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let n = 0; n < 5000; n++) {
      let s = '';
      const len = 1 + Math.floor(rnd() * 24);
      for (let k = 0; k < len; k++) s += chars[Math.floor(rnd() * chars.length)];
      const out = markdownToTypst(s);
      expect(out.includes('\u0000')).toBe(false);
      const noCode = out.replace(/`[^`]*`/g, '');
      const bad = noCode.replace(/\\\\/g, '').replace(/\\#/g, '').replace(/#(footnote|link|strong|emph)\b/g, '');
      if (!s.includes('`')) expect(bad.includes('#')).toBe(false);
    }
  });
});
