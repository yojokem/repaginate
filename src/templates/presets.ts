import { parseLayout, sanitizeHfText, type FreePresetId, type HeaderFooterPrefs, type LayoutPrefs, type PageNumbering, type PresetId, type ProPresetId } from '../lib/rpage-io';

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

// 0078 (799 §7 클로드 ②): Pro 프리미엄 판형 3종. 무료 3종(PRESET_BASELINE·골든 G01~G11)은 건드리지 않는다.
export type { ProPresetId };
/** 0079: PresetId가 6종이 되어 AnyPresetId는 별칭으로만 남긴다(0078 호출부 호환). */
export type AnyPresetId = PresetId;
export const PRO_PRESET_IDS: readonly ProPresetId[] = ['academic', 'book', 'handout'];

export const PRO_PRESET_BASELINE = {
  // 논문·리포트: A4, 넓은 여백, 제목 번호
  academic: {
    paper: 'a4',
    margin: '(top: 25mm, bottom: 25mm, x: 25mm)',
    size: '11pt',
    leading: '0.9em',
    justify: true,
    fallback: 'report',
  },
  // 전자책·에세이: A5, 안쪽/바깥 여백
  book: {
    paper: 'a5',
    margin: '(top: 18mm, bottom: 20mm, inside: 18mm, outside: 14mm)',
    size: '10pt',
    leading: '0.85em',
    justify: true,
    fallback: 'report',
  },
  // 발표 핸드아웃: A4, 큰 제목, 좁은 문단
  handout: {
    paper: 'a4',
    margin: '(top: 15mm, bottom: 15mm, x: 15mm)',
    size: '11pt',
    leading: '0.7em',
    justify: false,
    fallback: 'outline',
  },
} as const satisfies Record<ProPresetId, { fallback: FreePresetId } & Record<string, unknown>>;

export function isProPresetId(v: unknown): v is ProPresetId {
  return typeof v === 'string' && (PRO_PRESET_IDS as readonly string[]).includes(v);
}

/** 게이트 1곳(isPro) 기준: 무료 사용자가 Pro 판형을 요청하면 가장 가까운 무료 판형으로 내린다. */
export function resolvePreset(id: AnyPresetId, isPro: boolean): AnyPresetId {
  return isProPresetId(id) && !isPro ? PRO_PRESET_BASELINE[id].fallback : id;
}

/** 머리글/바닥글/쪽번호 옵션(842 §3: 편집·기본 서식은 무료). 무료·Pro 모두 반영, 차이는 무료 하단 Typeset 표기 유지뿐. 정의는 rpage-io(.rpage 왕복 검증과 공유), 여기서는 재노출만. */
export { MAX_HF_CHARS, sanitizeHfText, type HeaderFooterPrefs, type PageNumbering } from '../lib/rpage-io';

/** Typst 문자열 리터럴: 마크업 해석 없이 글자 그대로 찍힌다. \\ 와 " 만 이스케이프. */
export function typstString(s: string): string {
  return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

const NUMBERING_PATTERN: Record<PageNumbering, string> = { off: 'none', n: '"1"', 'n/total': '"1 / 1"' };

function pageChrome(isPro: boolean, hf?: HeaderFooterPrefs): { header: string; footer: string; numbering: string } {
  const watermark = 'align(right, text(size: 6.5pt, fill: rgb("#94a3b8"))[Typeset with Repaginate])';
  // 0081 v2(842 §3-4 #1): hf는 무료에서도 반영한다. isPro는 하단 표기 제거(게이트 5) 여부만 가른다.
  const head = sanitizeHfText(hf?.header);
  const foot = sanitizeHfText(hf?.footerText);
  const numbering = hf?.numbering && hf.numbering in NUMBERING_PATTERN ? NUMBERING_PATTERN[hf.numbering] : '"1 / 1"';
  const header = head ? `, header: align(center, text(size: 8pt, fill: rgb("#64748b"), ${typstString(head)}))` : '';
  const footText = foot ? `align(right, text(size: 7pt, fill: rgb("#64748b"), ${typstString(foot)}))` : '';
  if (!isPro) {
    return { header, footer: footText ? `stack(spacing: 2pt, ${footText}, ${watermark})` : watermark, numbering };
  }
  return { header, footer: footText || 'none', numbering };
}

/** 1251 배선 B: 쪽 단 수. 1이면 지정 없음. */
function pageColumns(n: number): { page: string; gutter: string } {
  return n > 1 ? { page: `, columns: ${n}`, gutter: `#set columns(gutter: ${COLUMN_GUTTER})\n` } : { page: '', gutter: '' };
}

function buildProPreamble(id: ProPresetId, layout: LayoutPrefs | undefined, hf: HeaderFooterPrefs | undefined, columns = 1): string {
  const cols = pageColumns(columns);
  const baseP = PRO_PRESET_BASELINE[id];
  const lp = parseLayout(layout);
  const p = lp
    ? { ...baseP, margin: `(top: ${lp.marginMm}mm, bottom: ${lp.marginMm}mm, x: ${lp.marginMm}mm)`, size: `${lp.fontPt}pt` }
    : baseP;
  const c = pageChrome(true, hf);
  const base = `
#set text(lang: "ko", region: "KR", font: ("${PRESET_FONTS.sans}",), size: ${p.size}, cjk-latin-spacing: auto, number-width: "tabular", fill: rgb("#0f172a"))
#show raw: set text(font: ("${PRESET_FONTS.mono}", "${PRESET_FONTS.sans}"), size: ${RAW_CODE_SIZE})
#show heading: set block(sticky: true)
#show raw.where(block: true): block.with(fill: rgb("#f8fafc"), inset: 8pt, radius: 4pt, width: 100%)
#set page(paper: "${p.paper}", margin: ${p.margin}${cols.page}${c.header}, footer: ${c.footer}, numbering: ${c.numbering})
${cols.gutter}#set par(leading: ${p.leading}, justify: ${p.justify})
`;
  if (id === 'academic') {
    return `${base}#set heading(numbering: "1.1")
#show heading.where(level: 1): set text(size: 14pt, weight: "bold")
#show heading.where(level: 2): set text(size: 12pt, weight: "semibold")
`;
  }
  if (id === 'book') {
    return `${base}#set par(first-line-indent: 1em)
#show heading.where(level: 1): it => { pagebreak(weak: true); block(below: 1.2em, text(size: 16pt, weight: "bold", it.body)) }
#show heading.where(level: 2): set text(size: 12pt, weight: "semibold")
`;
  }
  return `${base}#set list(indent: 1em, spacing: 0.6em)
#show heading.where(level: 1): it => block(below: 0.8em, text(size: 20pt, weight: "bold", it.body))
#show heading.where(level: 2): it => block(above: 1.2em, below: 0.5em, text(size: 14pt, weight: "semibold", fill: rgb("#1e293b"), it.body))
`;
}

export function buildTypstPreamble(
  presetIn: AnyPresetId,
  isPro = false,
  layout?: LayoutPrefs,
  hf?: HeaderFooterPrefs,
  /** 1251 배선 B: 문서 단 수(1~4). 없으면 프리셋 그대로 */
  columns?: number,
): string {
  const resolved = resolvePreset(presetIn, isPro);
  if (isProPresetId(resolved)) return buildProPreamble(resolved, layout, hf, columns);
  const preset: FreePresetId = resolved;
  const chrome = pageChrome(isPro, hf);
  const footer = chrome.footer;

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

  const cols = pageColumns(columns ?? p.columns);
  const page = `#set page(paper: "a4", margin: ${p.margin}${cols.page}${chrome.header}, footer: ${footer}, numbering: ${chrome.numbering})`;

  if (preset === '2col') {
    return `${base}${page}
${cols.gutter}#set par(leading: ${p.leading}, justify: ${p.justify})
#show heading.where(level: 1): set text(size: 12pt, weight: "bold")
#show heading.where(level: 2): set text(size: 10pt, weight: "semibold")
`;
  }

  if (preset === 'outline') {
    return `${base}${page}
${cols.gutter}#set par(leading: ${p.leading}, justify: ${p.justify})
#set list(indent: 1em, spacing: 0.45em)
#show heading.where(level: 1): it => block(below: 0.6em, text(size: 14pt, weight: "bold", it.body))
#show heading.where(level: 2): it => block(above: 1em, below: 0.4em, text(size: 11pt, weight: "semibold", fill: rgb("#1e293b"), it.body))
`;
  }

  // 'report' (A4 리포트)
  return `${base}${page}
${cols.gutter}#set par(leading: ${p.leading}, justify: ${p.justify})
#show heading.where(level: 1): set text(size: 16pt, weight: "bold")
#show heading.where(level: 2): set text(size: 12pt, weight: "semibold")
`;
}
