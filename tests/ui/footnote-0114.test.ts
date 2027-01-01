import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { formatEdit, FORMAT_ORDER, FORMAT_META, FOOTNOTE_PLACEHOLDER, type FormatEdit } from '../../src/ui/format';
import { markdownToTypst } from '../../src/core/transpile';

const apply = (v: string, ed: FormatEdit) => v.slice(0, ed.start) + ed.insert + v.slice(ed.end);

describe('0114 878 무료 각주 버튼', () => {
  it('서식 줄 맨 끝에 각주 버튼 1개', () => {
    expect(FORMAT_ORDER[FORMAT_ORDER.length - 1]).toBe('footnote');
    expect(FORMAT_META.footnote).toEqual({ label: '각주', aria: '각주 넣기' });
  });
  it('선택 없으면 자리 글을 넣고 그 글만 선택', () => {
    const v = '본문 끝';
    const ed = formatEdit('footnote', v, 5, 5);
    expect(apply(v, ed)).toBe(`본문 끝^[${FOOTNOTE_PLACEHOLDER}]`);
    expect(apply(v, ed).slice(ed.selStart, ed.selEnd)).toBe(FOOTNOTE_PLACEHOLDER);
  });
  it('선택한 글은 각주 내용이 되고 앞뒤 공백은 밖, 줄바꿈은 공백 1칸', () => {
    const v = '가 출처\n2026 나';
    const ed = formatEdit('footnote', v, 1, 10);
    expect(apply(v, ed)).toBe('가 ^[출처 2026] 나');
    expect(apply(v, ed).slice(ed.selStart, ed.selEnd)).toBe('출처 2026');
  });
});

describe('0114 878 각주 조판 변환', () => {
  it('^[...] → #footnote[...], 안쪽 굵게도 변환', () => {
    const t = markdownToTypst('본문^[**출처**: 내부 자료] 끝');
    expect(t).toContain('#footnote[#strong[출처]: 내부 자료]');
    expect(t).not.toContain('\u0000');
  });
  it('이스케이프된 \\^[ 와 인라인 코드 안은 각주 아님', () => {
    expect(markdownToTypst('가 \\^[아님] 나')).not.toContain('#footnote');
    expect(markdownToTypst('가 `^[코드]` 나')).not.toContain('#footnote');
  });
  it('각주 안 #·/ 같은 기호는 이스케이프 (코드 주입 0)', () => {
    const t = markdownToTypst('가^[#eval("1") // x] 나');
    expect(t).toContain('#footnote[\\#eval("1") \\/\\/ x]');
  });
  it('링크와 나란히 써도 둘 다 유지', () => {
    const t = markdownToTypst('[누리](https://example.com)^[주석]');
    expect(t).toContain('#link("https://example.com")[누리]');
    expect(t).toContain('#footnote[주석]');
  });
  it('isPro·ENABLE_PRO_UI 분기 0 (무료)', () => {
    const f = readFileSync('src/ui/format.ts', 'utf8');
    expect(f).not.toMatch(/isPro|ENABLE_PRO_UI/);
  });
});
