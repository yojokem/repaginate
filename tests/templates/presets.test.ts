import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  buildTypstPreamble,
  COLUMN_GUTTER,
  PRESET_BASELINE,
  PRESET_FONTS,
  RAW_CODE_SIZE,
} from '../../src/templates/presets';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');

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

// 105-클로드 지적(#289 vs 골든 기준선 불일치) 재발 방지: 제품 프리셋 = 골든 정본.
describe('골든 기준선 정합 (tests/golden G01·G02·G07·G11 · manifest preset_audit)', () => {
  const goldenSrc = (id: string) => readFileSync(join(root, 'tests/golden', `${id}.typ`), 'utf8');

  // 프리셋별 대표 골든: report=G01, outline=G02, 2col=G07 (G11도 같은 프리앰블)
  const GOLDEN: Record<keyof typeof PRESET_BASELINE, string[]> = {
    '2col': ['G07', 'G11'],
    outline: ['G02'],
    report: ['G01'],
  };

  function goldenParams(id: string) {
    const src = goldenSrc(id);
    const page = src.match(/#set page\(([^\n]+)\)/)?.[1] ?? '';
    const text = src.match(/#set text\(([^\n]+)\)/)?.[1] ?? '';
    const par = src.match(/#set par\(leading: ([0-9.]+em), justify: (true|false)\)/);
    return {
      margin: page.match(/margin: (\([^)]*\))/)?.[1],
      columns: /columns: 2/.test(page) ? 2 : 1,
      numbering: /numbering: "1 \/ 1"/.test(page),
      langKo: /lang: "ko"/.test(text),
      regionKr: /region: "KR"/.test(text),
      font: text.match(/font: "([^"]+)"/)?.[1],
      size: text.match(/size: ([0-9.]+pt)/)?.[1],
      cjkLatinSpacing: /cjk-latin-spacing: auto/.test(text),
      numberWidth: /number-width: "tabular"/.test(text),
      leading: par?.[1],
      justify: par?.[2] === 'true',
      gutter: src.includes('#set columns(gutter: 7mm)'),
      stickyHeading: src.includes('#show heading: set block(sticky: true)'),
    };
  }

  it.each(Object.entries(GOLDEN).flatMap(([preset, ids]) => ids.map((id) => [id, preset] as const)))(
    '%s 골든 프리앰블 파라미터가 PRESET_BASELINE과 같다',
    (id, preset) => {
      const g = goldenParams(id);
      const b = PRESET_BASELINE[preset as keyof typeof PRESET_BASELINE];
      expect(g.margin).toBe(b.margin);
      expect(g.columns).toBe(b.columns);
      expect(g.size).toBe(b.size);
      expect(g.leading).toBe(b.leading);
      expect(g.justify).toBe(b.justify);
      expect(g.numbering).toBe(true);
      expect(g.langKo).toBe(true);
      expect(g.regionKr).toBe(true);
      expect(g.font).toBe('RepaginateSansKR');
      expect(g.cjkLatinSpacing).toBe(true);
      expect(g.numberWidth).toBe(true);
      expect(g.gutter).toBe(preset === '2col');
      expect(g.stickyHeading).toBe(true);
    }
  );

  it.each(['2col', 'outline', 'report'] as const)(
    '%s: buildTypstPreamble 출력에 골든 파라미터·region KR·number-width tabular·raw 0.88em이 들어 있다',
    (preset) => {
      const out = buildTypstPreamble(preset);
      const b = PRESET_BASELINE[preset];
      const pageCols = b.columns === 2 ? ', columns: 2' : '';
      expect(out).toContain(`margin: ${b.margin}${pageCols}`);
      expect(out).toContain('numbering: "1 / 1"');
      expect(out).toContain(
        `#set text(lang: "ko", region: "KR", font: ("RepaginateSansKR",), size: ${b.size}, cjk-latin-spacing: auto, number-width: "tabular"`
      );
      expect(out).toContain(`#set par(leading: ${b.leading}, justify: ${b.justify})`);
      expect(out).toContain(
        '#show raw: set text(font: ("RepaginateMono", "RepaginateSansKR"), size: 0.88em)'
      );
      expect(out).not.toContain('size: 8.2pt');
      expect(RAW_CODE_SIZE).toBe('0.88em');
      if (preset === '2col') expect(out).toContain('#set columns(gutter: 7mm)');
      else expect(out).not.toContain('#set columns(');
    }
  );

  it('manifest.json preset_audit 파라미터가 PRESET_BASELINE과 같다', () => {
    const manifest = JSON.parse(readFileSync(join(root, 'tests/golden/manifest.json'), 'utf8'));
    const audit = manifest.preset_audit.params;
    for (const preset of ['2col', 'outline', 'report'] as const) {
      const a = audit[preset];
      const b = PRESET_BASELINE[preset];
      expect(`(top: ${a.margin.top}, bottom: ${a.margin.bottom}, x: ${a.margin.x})`).toBe(b.margin);
      expect(a.columns).toBe(b.columns);
      expect(a.size).toBe(b.size);
      expect(a.leading).toBe(b.leading);
      expect(a.justify).toBe(b.justify);
      expect(a.gutter).toBe(preset === '2col' ? COLUMN_GUTTER : null);
    }
  });
});
