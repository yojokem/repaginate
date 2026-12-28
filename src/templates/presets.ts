import { parseLayout, type LayoutPrefs, type PresetId } from '../lib/rpage-io';

// v0.1 3종 핵심 프리셋 프리앰블 — 골든 기준선 정합 (17-2 #229·#261 · G01~G11 · manifest preset_audit)
//  ① 번들 폰트명: RepaginateSansKR / RepaginateMono (.ttf, public/fonts/) 단일화 (#296)
//  ② 2단(2col) 단 간격: #set columns(gutter: 7mm) 확정 (#229 기준선 · 86-피클 C4)
//  ③ 105-클로드 지적(#289 값 vs 골든 불일치) 해소: 여백·글자·행간·region/number-width·raw 0.88em을 골든 정본에 일치
export const PRESET_FONTS = {
  sans: 'RepaginateSansKR',
  mono: 'RepaginateMono',
} as const;

export const COLUMN_GUTTER = '7mm';
export const RAW_CODE_SIZE = '0.88em';

// tests/golden/G01.typ(report)·G02.typ(outline)·G07.typ/G11.typ(2col) 프리앰블 실측값
export const PRESET_BASELINE = {
  '2col': {
    margin: '(top: 14mm, bottom: 14mm, x: 12mm)',
    columns: 2,
    size: '9pt',
    leading: '0.65em',
    justify: false,
  },
  outline: {
    margin: '(top: 16mm, bottom: 16mm, x: 16mm)',
    columns: 1,
    size: '10pt',
    leading: '0.72em',
    justify: false,
  },
  report: {
    margin: '(top: 22mm, bottom: 22mm, x: 20mm)',
    columns: 1,
    size: '10.5pt',
    leading: '0.8em',
    justify: true,
  },
} as const;

export function buildTypstPreamble(preset: PresetId, isPro = false, layout?: LayoutPrefs): string {
  const footer = isPro
    ? 'none'
    : 'align(right, text(size: 6.5pt, fill: rgb("#94a3b8"))[Typeset with Repaginate])';

  const baseP = PRESET_BASELINE[preset];
  // 298 #4 P5: 유효한 LayoutPrefs만 여백(4면 동일)·본문 글자 크기를 덮어쓴다. 없으면 골든 기준선 그대로.
  const lp = parseLayout(layout);
  const p = lp
    ? { ...baseP, margin: `(top: ${lp.marginMm}mm, bottom: ${lp.marginMm}mm, x: ${lp.marginMm}mm)`, size: `${lp.fontPt}pt` }
    : baseP;

  const base = `
#set text(lang: "ko", region: "KR", font: ("${PRESET_FONTS.sans}",), size: ${p.size}, cjk-latin-spacing: auto, number-width: "tabular", fill: rgb("#0f172a"))
#show raw: set text(font: ("${PRESET_FONTS.mono}", "${PRESET_FONTS.sans}"), size: ${RAW_CODE_SIZE})
#show heading: set block(sticky: true)
#show raw.where(block: true): block.with(fill: rgb("#f8fafc"), inset: 8pt, radius: 4pt, width: 100%)
`;

  const pageCols = p.columns === 2 ? ', columns: 2' : '';
  const page = `#set page(paper: "a4", margin: ${p.margin}${pageCols}, footer: ${footer}, numbering: "1 / 1")`;

  if (preset === '2col') {
    return `${base}${page}
#set columns(gutter: ${COLUMN_GUTTER})
#set par(leading: ${p.leading}, justify: ${p.justify})
#show heading.where(level: 1): set text(size: 12pt, weight: "bold")
#show heading.where(level: 2): set text(size: 10pt, weight: "semibold")
`;
  }

  if (preset === 'outline') {
    return `${base}${page}
#set par(leading: ${p.leading}, justify: ${p.justify})
#set list(indent: 1em, spacing: 0.45em)
#show heading.where(level: 1): it => block(below: 0.6em, text(size: 14pt, weight: "bold", it.body))
#show heading.where(level: 2): it => block(above: 1em, below: 0.4em, text(size: 11pt, weight: "semibold", fill: rgb("#1e293b"), it.body))
`;
  }

  // 'report' (A4 리포트)
  return `${base}${page}
#set par(leading: ${p.leading}, justify: ${p.justify})
#show heading.where(level: 1): set text(size: 16pt, weight: "bold")
#show heading.where(level: 2): set text(size: 12pt, weight: "semibold")
`;
}
