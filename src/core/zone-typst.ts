// 배선 B (1251-피클): 구역별·문서 단 수(1~4)를 실제 Typst 조판으로 바꾼다. 순수 함수, DOM·저장소·네트워크 0.
// - 구역에 조판 설정이 없으면 기존 경로(markdownToTypst + 프리앰블)와 글자까지 같은 결과를 낸다.
// - 구역 경계는 줄 단위로 맞추고, 코드 펜스와 표는 쪼개지 않는다.
import { buildTypstPreamble, COLUMN_GUTTER, PRESET_BASELINE, isProPresetId, resolvePreset, type AnyPresetId } from '../templates/presets';
import type { HeaderFooterPrefs, LayoutPrefs } from '../lib/rpage-io';
import type { DocZones, ZoneColumns, ZoneStyle } from '../lib/zones';
import { markdownToTypst, PAGEBREAK_LINE } from './transpile';

interface Line {
  start: number;
  end: number; // 줄바꿈 포함
  text: string;
}
interface Span {
  start: number;
  end: number;
}

function splitLines(text: string): Line[] {
  const out: Line[] = [];
  let start = 0;
  while (start < text.length) {
    const nl = text.indexOf('\n', start);
    const end = nl === -1 ? text.length : nl + 1;
    out.push({ start, end, text: text.slice(start, nl === -1 ? end : nl) });
    start = end;
  }
  return out;
}

/** 나누면 깨지는 덩어리(코드 펜스, 이어진 표 줄)와 펜스 밖 쪽 나눔 줄. */
function scanBlocks(lines: Line[]): { solid: Span[]; breaks: Line[] } {
  const solid: Span[] = [];
  const breaks: Line[] = [];
  let fence: number | null = null;
  let tableStart: number | null = null;
  const closeTable = (end: number): void => {
    if (tableStart !== null) solid.push({ start: tableStart, end });
    tableStart = null;
  };
  for (const l of lines) {
    if (l.text.trimStart().startsWith('```')) {
      closeTable(l.start);
      if (fence === null) fence = l.start;
      else {
        solid.push({ start: fence, end: l.end });
        fence = null;
      }
      continue;
    }
    if (fence !== null) continue;
    if (l.text.includes('|')) {
      tableStart ??= l.start;
      continue;
    }
    closeTable(l.start);
    if (PAGEBREAK_LINE.test(l.text)) breaks.push(l);
  }
  const last = lines[lines.length - 1].end;
  closeTable(last);
  if (fence !== null) solid.push({ start: fence, end: last });
  return { solid, breaks };
}

export interface ZoneSegment {
  text: string;
  /** 구역이면 그 구역의 스타일, 구역 밖이면 undefined */
  style?: ZoneStyle;
  /** 앞에 수동 쪽 나눔이 있었는지 */
  breakBefore: boolean;
}

/** 본문을 구역 안·밖 조각으로 나눈다. 조각을 이으면 쪽 나눔 줄만 빠지고 나머지 글은 그대로다. */
export function splitByZones(text: string, zones: DocZones | undefined): ZoneSegment[] {
  const lines = splitLines(text);
  if (lines.length === 0) return [];
  const { solid, breaks } = scanBlocks(lines);
  const lineAt = (p: number): Line => lines.find((l) => p >= l.start && p < l.end) ?? lines[lines.length - 1];
  const raw: Array<Span & { style?: ZoneStyle }> = [];
  let cursor = 0;
  for (const z of zones?.zones ?? []) {
    if (!z.style) continue; // 조판 설정이 없는 구역은 둘레 글과 함께 흐른다
    let start = lineAt(z.range.start).start;
    let end = lineAt(z.range.end - 1).end;
    for (const s of solid) {
      if (start > s.start && start < s.end) start = s.start;
      if (end > s.start && end < s.end) end = s.end;
    }
    start = Math.max(start, cursor);
    if (end <= start) continue;
    if (start > cursor) raw.push({ start: cursor, end: start });
    raw.push({ start, end, style: z.style });
    cursor = end;
  }
  if (cursor < text.length) raw.push({ start: cursor, end: text.length });

  const out: ZoneSegment[] = [];
  let pending = false;
  for (const seg of raw) {
    let from = seg.start;
    const push = (to: number): void => {
      const t = text.slice(from, to);
      if (t.trim() === '') return;
      out.push({ text: t, ...(seg.style ? { style: seg.style } : {}), breakBefore: pending });
      pending = false;
    };
    for (const b of breaks) {
      if (b.start < seg.start || b.start >= seg.end) continue;
      push(b.start);
      pending = true;
      from = b.end;
    }
    push(seg.end);
  }
  return out;
}

/**
 * 단 높이를 맞추는 Typst 함수. Typst columns는 높이를 맞추지 않아 짧은 구역이 첫 단에만 몰린다.
 * 단 높이를 총높이/단수에서 시작해 마지막 단이 넘치지 않을 때까지 늘린다(반복 상한 60).
 * 한 쪽보다 긴 내용은 쪽을 넘겨야 하므로 맞추지 않고 그대로 흘린다.
 */
export const BALANCED_COLUMNS_DEF = `#let rpcols(n, body) = layout(size => {
  let g = ${COLUMN_GUTTER}
  let c = columns(n, gutter: g, body)
  let h = measure(block(width: (size.width - g * (n - 1)) / n, body)).height / n
  let cap = size.height * 0.9
  let i = 0
  while i < 60 and h < cap and measure(c, width: size.width, height: h).height >= h - 0.01pt { h += 4pt; i += 1 }
  if h >= cap or i >= 60 { c } else { block(height: h, width: 100%, breakable: false, c) }
})`;

/** MED-1301-1: 이보다 짧은 글만 단 높이를 맞춘다. 2단 한 쪽을 넘지 않게 잡은 값이다. */
export const BALANCE_MAX_BYTES = 2500;

export interface DocTypstInput {
  text: string;
  preset: AnyPresetId;
  isPro: boolean;
  layout?: LayoutPrefs;
  hf?: HeaderFooterPrefs;
  /** 문서 단 수. 없으면 프리셋 그대로 */
  columns?: ZoneColumns;
  zones?: DocZones;
}

export function buildDocumentTypst(input: DocTypstInput): string {
  const { text, preset, isPro, layout, hf, columns, zones } = input;
  const whole = markdownToTypst(text); // 64 KiB 상한과 오류 코드는 기존 경로 그대로
  const styled = zones?.zones.some((z) => z.style?.columns !== undefined || z.style?.fontPt !== undefined) ?? false;
  const resolved = resolvePreset(preset, isPro);
  const docCols = columns ?? (isProPresetId(resolved) ? 1 : PRESET_BASELINE[resolved].columns);
  if (!styled) {
    // MED-1301-1: 쪽 단은 높이를 맞추지 않아 짧은 글은 오른쪽 단이 빈다.
    // 쪽 나눔·각주가 있는 글과 긴 글은 쪽을 넘길 수 있으므로 기존 쪽 단을 그대로 쓴다.
    const balance =
      docCols > 1 &&
      !isProPresetId(resolved) &&
      new TextEncoder().encode(text).length <= BALANCE_MAX_BYTES &&
      !/#pagebreak\(|#footnote\[/.test(whole);
    if (!balance) return `${buildTypstPreamble(preset, isPro, layout, hf, columns)}\n${whole}`;
    return `${buildTypstPreamble(preset, isPro, layout, hf, 1)}\n${BALANCED_COLUMNS_DEF}\n#rpcols(${docCols})[\n${whole}\n]`;
  }

  const body = splitByZones(text, zones).map((seg) => {
    const n = seg.style?.columns ?? docCols;
    const font = seg.style?.fontPt !== undefined ? `#set text(size: ${seg.style.fontPt}pt)\n` : '';
    // book의 h1은 새 쪽에서 시작하는데, 단 안에서는 쪽 나눔을 쓸 수 없어 제목 모양만 유지한다.
    const h1 = n > 1 && resolved === 'book' ? '#show heading.where(level: 1): it => block(below: 1.2em, text(size: 16pt, weight: "bold", it.body))\n' : '';
    const inner = `${font}${h1}${markdownToTypst(seg.text)}`;
    const out = n > 1 ? `#rpcols(${n})[\n${inner}\n]` : font ? `#[\n${inner}\n]` : inner;
    return `${seg.breakBefore ? '#pagebreak(weak: true)\n' : ''}${out}`;
  });
  return `${buildTypstPreamble(preset, isPro, layout, hf, 1)}\n${BALANCED_COLUMNS_DEF}\n${body.join('\n\n')}`;
}
