import type { PresetId } from '../lib/rpage-io';

// #289 v0.1 3종 핵심 프리셋 프리앰블 + #296 정합 2건
//  ① 번들 폰트명: RepaginateSansKR / RepaginateMono (.ttf, public/assets/fonts/) 단일화
//  ② 2단(2col) 단 간격: #set columns(gutter: 7mm) 확정 (#229 기준선 · 86-피클 C4)
export const PRESET_FONTS = {
  sans: 'RepaginateSansKR',
  mono: 'RepaginateMono',
} as const;

export const COLUMN_GUTTER = '7mm';

export function buildTypstPreamble(preset: PresetId, isPro = false): string {
  const footer = isPro
    ? 'none'
    : 'align(right, text(size: 6.5pt, fill: rgb("#94a3b8"))[Typeset with Repaginate])';

  const base = `
#set text(font: ("${PRESET_FONTS.sans}",), lang: "ko", cjk-latin-spacing: auto, fill: rgb("#0f172a"))
#show heading: set block(sticky: true)
#show raw: set text(font: ("${PRESET_FONTS.mono}", "${PRESET_FONTS.sans}"), size: 8.2pt)
#show raw.where(block: true): block.with(fill: rgb("#f8fafc"), inset: 8pt, radius: 4pt, width: 100%)
`;

  if (preset === '2col') {
    return `${base}
#set page(paper: "a4", margin: (x: 13mm, y: 14mm), columns: 2, footer: ${footer})
#set columns(gutter: ${COLUMN_GUTTER})
#set text(size: 8.8pt)
#set par(leading: 0.62em, justify: false)
#show heading.where(level: 1): set text(size: 12pt, weight: "bold")
#show heading.where(level: 2): set text(size: 10pt, weight: "semibold")
`;
  }

  if (preset === 'outline') {
    return `${base}
#set page(paper: "a4", margin: (x: 16mm, y: 16mm), footer: ${footer})
#set text(size: 9.8pt)
#set par(leading: 0.68em, justify: false)
#set list(indent: 1em, spacing: 0.45em)
#show heading.where(level: 1): it => block(below: 0.6em, text(size: 14pt, weight: "bold", it.body))
#show heading.where(level: 2): it => block(above: 1em, below: 0.4em, text(size: 11pt, weight: "semibold", fill: rgb("#1e293b"), it.body))
`;
  }

  // 'report' (A4 리포트)
  return `${base}
#set page(paper: "a4", margin: (x: 20mm, y: 20mm), footer: ${footer}, numbering: "1 / 1")
#set text(size: 10.2pt)
#set par(leading: 0.72em, justify: true)
#show heading.where(level: 1): set text(size: 16pt, weight: "bold")
#show heading.where(level: 2): set text(size: 12pt, weight: "semibold")
`;
}
