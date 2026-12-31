import { describe, it, expect } from 'vitest';
import {
  buildTypstPreamble,
  PRO_PRESET_IDS,
  PRO_PRESET_BASELINE,
  resolvePreset,
  sanitizeHfText,
  typstString,
  MAX_HF_CHARS,
} from '../../src/templates/presets';

describe('0078 Pro 프리미엄 판형 3종 + 머리글/바닥글', () => {
  it('0081 v2(842 §3): 무료 3종도 hf 반영, 하단 Typeset 표기 유지 / hf 없으면 기존 바이트 동일', () => {
    for (const id of ['2col', 'outline', 'report'] as const) {
      const withHf = buildTypstPreamble(id, false, undefined, { header: 'H', footerText: 'F', numbering: 'off' });
      expect(withHf).toContain('"H"');
      expect(withHf).toContain('"F"');
      expect(withHf).toContain('numbering: none');
      expect(withHf).toContain('Typeset with Repaginate');
      expect(buildTypstPreamble(id, false, undefined, undefined)).toBe(buildTypstPreamble(id, false));
    }
  });

  it('isPro=true + hf 없음은 기존 Pro 출력과 동일(footer: none, 1 / 1)', () => {
    const out = buildTypstPreamble('report', true);
    expect(out).toContain('footer: none, numbering: "1 / 1")');
    expect(out).not.toContain('header:');
  });

  it('무료 사용자가 Pro 판형을 요청하면 fallback 무료 판형으로 내린다', () => {
    for (const id of PRO_PRESET_IDS) {
      const fb = PRO_PRESET_BASELINE[id].fallback;
      expect(resolvePreset(id, false)).toBe(fb);
      expect(buildTypstPreamble(id, false)).toBe(buildTypstPreamble(fb, false));
      expect(resolvePreset(id, true)).toBe(id);
    }
  });

  it('Pro 판형 3종은 각자 용지·여백을 쓰고 표기를 넣지 않는다', () => {
    expect(buildTypstPreamble('academic', true)).toContain('paper: "a4", margin: (top: 25mm, bottom: 25mm, x: 25mm)');
    expect(buildTypstPreamble('academic', true)).toContain('#set heading(numbering: "1.1")');
    expect(buildTypstPreamble('book', true)).toContain('paper: "a5"');
    expect(buildTypstPreamble('book', true)).toContain('inside: 18mm, outside: 14mm');
    expect(buildTypstPreamble('handout', true)).toContain('size: 20pt');
    for (const id of PRO_PRESET_IDS) expect(buildTypstPreamble(id, true)).not.toContain('Typeset with Repaginate');
  });

  it('Pro 판형에도 LayoutPrefs(여백·글자) 덮어쓰기가 적용된다', () => {
    const out = buildTypstPreamble('book', true, { marginMm: 15, fontPt: 10 });
    expect(out).toContain('margin: (top: 15mm, bottom: 15mm, x: 15mm)');
    expect(out).toContain('size: 10pt,');
  });

  it('머리글·바닥글 문구와 쪽번호 형식(Pro만)', () => {
    const out = buildTypstPreamble('report', true, undefined, { header: '2026 연구 보고', footerText: '내부 검토용', numbering: 'n' });
    expect(out).toContain('header: align(center, text(size: 8pt, fill: rgb("#64748b"), "2026 연구 보고"))');
    expect(out).toContain('footer: align(right, text(size: 7pt, fill: rgb("#64748b"), "내부 검토용"))');
    expect(out).toContain('numbering: "1")');
    expect(buildTypstPreamble('outline', true, undefined, { numbering: 'off' })).toContain('numbering: none)');
  });

  it('문구는 Typst 마크업으로 해석되지 않게 문자열 리터럴로 이스케이프', () => {
    expect(typstString('a"b\\c')).toBe('"a\\"b\\\\c"');
    const out = buildTypstPreamble('report', true, undefined, { header: '#import "x" ] [ $' });
    expect(out).toContain('"#import \\"x\\" ] [ $"');
  });

  it('sanitizeHfText: 비문자·빈값 버림, 제어문자·줄바꿈 정리, 60자 상한', () => {
    expect(sanitizeHfText(1)).toBeUndefined();
    expect(sanitizeHfText('   ')).toBeUndefined();
    expect(sanitizeHfText('a\nb\u0000c')).toBe('a b c');
    expect(Array.from(sanitizeHfText('가'.repeat(100))!).length).toBe(MAX_HF_CHARS);
  });
});
