import { describe, it, expect } from 'vitest';
import { markdownToTypst, MAX_INPUT_BYTES } from '../../src/core/transpile';

describe('Notion/ChatGPT paste -> Typst 8 edge cases (#270)', () => {
  it('1. escapes Typst reserved chars in body text', () => {
    const out = markdownToTypst('가격 $29 / #태그 / test@a.com / <주의>');
    expect(out).toContain('\\$29');
    expect(out).toContain('\\#태그');
    expect(out).toContain('test\\@a.com');
    expect(out).toContain('\\<주의\\>');
    expect(out).not.toContain('가격 $29');
  });

  it('2. emits #strong[] for CJK+paren bold safely', () => {
    const out = markdownToTypst('**핵심(Core)**요약');
    expect(out).toContain('#strong[핵심(Core)]요약');
  });

  it('3. preserves raw chars inside inline & fenced code', () => {
    const out = markdownToTypst('`$29 #raw`\n```\nconst a = $1;\n```');
    expect(out).toContain('`$29 #raw`');
    expect(out).toContain('const a = $1;');
    expect(out).not.toContain('\\$29');
    expect(out).not.toContain('\\$1');
  });

  it('4. maps Notion task checkboxes to Unicode glyphs', () => {
    const out = markdownToTypst('- [ ] 미완료\n- [x] 완료');
    expect(out).toContain('- ☐ 미완료');
    expect(out).toContain('- ☑ 완료');
  });

  it('5. converts horizontal rules to #line', () => {
    const rule = '#line(length: 100%, stroke: 0.5pt + luma(200))';
    expect(markdownToTypst('위\n\n---\n\n아래')).toContain(rule);
    expect(markdownToTypst('***')).toBe(rule);
  });

  it('6. blocks unsafe link schemes and allows https/mailto', () => {
    const unsafe = markdownToTypst('[클릭](javascript:alert(1))');
    expect(unsafe).not.toContain('#link(');
    expect(unsafe).toContain('클릭');
    expect(markdownToTypst('[문서](https://example.com)')).toContain('#link("https://example.com")[문서]');
    expect(markdownToTypst('[메일](mailto:a@b.com)')).toContain('#link("mailto:a@b.com")[메일]');
  });

  it('7. pads jagged markdown table rows to header column count', () => {
    const out = markdownToTypst('| A | B | C |\n|---|---|---|\n| 1 |');
    expect(out).toContain('columns: 3');
    expect(out).toContain('[#strong[A]]');
    // 헤더 3열 + 본문 1행(부족한 2칸은 빈 셀 []로 패딩)
    expect(out).toContain('[1], [], []');
  });

  it('8. preserves nested list indentation', () => {
    const out = markdownToTypst('- 상위\n  - 하위\n    - 최하위');
    const lines = out.split('\n');
    expect(lines).toContain('- 상위');
    expect(lines).toContain('  - 하위');
    expect(lines).toContain('    - 최하위');
  });
});

describe('84-클로드B C1: 64 KiB input boundary (65,536 B / 65,537 B)', () => {
  it('65,536 B 입력은 통과한다', () => {
    expect(MAX_INPUT_BYTES).toBe(65_536);
    const input = 'a'.repeat(65_536);
    expect(new TextEncoder().encode(input).byteLength).toBe(65_536);
    expect(() => markdownToTypst(input)).not.toThrow();
    expect(markdownToTypst(input)).toBe(input);
  });

  it('65,537 B 입력은 INPUT_TOO_LARGE로 차단한다', () => {
    const input = 'a'.repeat(65_537);
    expect(new TextEncoder().encode(input).byteLength).toBe(65_537);
    expect(() => markdownToTypst(input)).toThrow('INPUT_TOO_LARGE');
  });
});
