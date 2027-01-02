import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildRpagePayload, parseHf, parseRpage, serializeRpage } from '../../src/lib/rpage-io';
import { buildTypstPreamble } from '../../src/templates/presets';

describe('0081 .rpage hf 왕복 (허용값 밖 버림)', () => {
  it('유효한 hf·layout은 저장 -> 불러오기 왕복에서 보존', () => {
    const json = serializeRpage('academic', '# t', { marginMm: 15, fontPt: 10 }, undefined, {
      header: '1학기 기말',
      footerText: '강의 노트',
      numbering: 'n',
    });
    const back = parseRpage(json);
    expect(back.layout).toEqual({ marginMm: 15, fontPt: 10 });
    expect(back.hf).toEqual({ header: '1학기 기말', footerText: '강의 노트', numbering: 'n' });
  });
  it('모르는 numbering·문자열 아닌 값·빈 문자열은 버리고, 남는 값이 없으면 hf 자체가 없다', () => {
    expect(parseHf({ header: 3, footerText: '   ', numbering: 'roman' })).toBeUndefined();
    expect(parseHf({ header: 'a\nb\u0007c', numbering: 'n/total', extra: 1 })).toEqual({ header: 'a b c', numbering: 'n/total' });
    expect(parseHf('x')).toBeUndefined();
    expect(buildRpagePayload('2col', 'x', undefined, undefined, { numbering: 'x' as never }).hf).toBeUndefined();
  });
  it('60자 상한은 저장 시점에 적용', () => {
    const long = '가'.repeat(80);
    expect(parseRpage(serializeRpage('book', 'x', undefined, undefined, { header: long })).hf?.header).toBe('가'.repeat(60));
  });
});

describe('0081 v2 렌더 반영: 무료도 hf 반영 + 하단 표기 유지 (842 §3)', () => {
  const hf = { header: 'A "q" \\ b', footerText: '노트', numbering: 'off' as const };
  it('hf 없으면 무료 출력 불변(골든 기준선)', () => {
    const free = buildTypstPreamble('report', false);
    expect(free).toContain('footer: align(right, text(size: 6.5pt');
    expect(free).toContain('numbering: "1 / 1"');
    expect(free).not.toContain('header:');
  });
  it('무료 판형도 머리글·바닥글·쪽번호 반영, Typeset 표기 유지', () => {
    const free = buildTypstPreamble('report', false, undefined, hf);
    expect(free).toContain('Typeset with Repaginate');
    expect(free).toContain('"노트"');
    expect(free).toContain('header: align(center');
    expect(free).toContain('"A \\"q\\" \\\\ b"');
    expect(free).toContain('numbering: none');
    expect(free).toContain('stack(spacing: 2pt');
  });
  it('isPro=false로 Pro 판형 요청 -> fallback 무료 판형에 layout·hf 반영 + 표기 유지', () => {
    const p = buildTypstPreamble('academic', false, { marginMm: 12, fontPt: 9.5 }, hf);
    expect(p).toContain('Typeset with Repaginate');
    expect(p).toContain('"노트"');
    expect(p).toContain('12mm');
    expect(p).toContain('size: 9.5pt');
  });
  it('Pro는 표기 없음 + hf 반영', () => {
    const p = buildTypstPreamble('report', true, undefined, hf);
    expect(p).not.toContain('Typeset with Repaginate');
    expect(p).toContain('"노트"');
  });
});

// G12~G14: Pro 3종 × layout + hf 프리앰블 기준 단언(.typ 골든 파일 생성은 typst 실컴파일 회차 몫)
describe('G12~G14 Pro 판형 layout·hf 배선', () => {
  const cases = [
    ['G12', 'academic', { marginMm: 20, fontPt: 10.5 }, { header: '논문 초안', numbering: 'n' }, /numbering: "1"/, /#set heading\(numbering: "1\.1"\)/],
    ['G13', 'book', { marginMm: 15, fontPt: 10 }, { footerText: '1장', numbering: 'n/total' }, /numbering: "1 \/ 1"/, /first-line-indent: 1em/],
    ['G14', 'handout', { marginMm: 12, fontPt: 9.5 }, { header: 'A "q" \\ b', numbering: 'off' }, /numbering: none/, /#set list\(indent: 1em/],
  ] as const;
  for (const [g, id, layout, hf, num, signature] of cases) {
    it(`${g} ${id}`, () => {
      const p = buildTypstPreamble(id, true, layout, hf);
      expect(p).toContain(`margin: (top: ${layout.marginMm}mm, bottom: ${layout.marginMm}mm, x: ${layout.marginMm}mm)`);
      expect(p).toContain(`size: ${layout.fontPt}pt`);
      expect(p).toMatch(num);
      expect(p).toMatch(signature);
      expect(p).not.toContain('Typeset with Repaginate');
      if ('header' in hf && hf.header) expect(p).toContain('header: align(center');
      if ('footerText' in hf && hf.footerText) expect(p).toContain(`"${hf.footerText}"`);
    });
  }
  it('G14 Typst 문자열 이스케이프: \\ 와 " 만', () => {
    expect(buildTypstPreamble('handout', true, undefined, { header: 'A "q" \\ b' })).toContain('"A \\"q\\" \\\\ b"');
  });
});

describe('0081 app.ts 배선 (불러온 layout·hf를 조판·저장에 싣기)', () => {
  const app = readFileSync('src/ui/app.ts', 'utf8');
  it('조판·저장 2곳·불러오기 반영', () => {
    expect(app).toMatch(/buildDocumentTypst\(\{[^}]*isPro: gate\.isPro,[^}]*layout: fileLayout,[^}]*hf: fileHf,/); // 1251: 조판 생성기로 옮김
    expect(app).toMatch(/exportRpageV2\(\{[^}]*layout: fileLayout,[^}]*hf: fileHf,/); // 0193: 저장 1곳(v2)
    expect(app.match(/saveRpageFile\(\)/g)).toHaveLength(2); // 저장 버튼 · 복구 버튼
    expect(app).toContain('fileLayout = imported.layout;');
    expect(app).toContain('fileHf = imported.hf;');
  });
});
