/**
 * 0190 · 축2: 현행 편집 상태(원문 + 구역) → DocumentIR, IR → content.md.
 * 참조 패턴: Figma Frame(구역 = 순서 있는 독립 레이어) · Google Docs 문서 모델(본문 + 범위 주석).
 * - 구역 밖 본문은 암묵 구역(explicit false)으로 감싸 모든 블록이 정확히 한 구역에 속하게 한다.
 * - 현행 ZoneDef(1단/2단)는 IR columns 1~4의 부분집합으로 그대로 옮긴다.
 */
import type { ZoneDef } from '../lib/zones';
import { blocksToMarkdown, markdownToBlocks } from './markdown';
import { IR_VERSION, type DocumentIR, type DocumentMeta, type PageSetup, type TypographyStyle, type Zone } from './types';

export const DEFAULT_TYPOGRAPHY: TypographyStyle = Object.freeze({
  fontPt: 10,
  lineHeight: 1.5,
  letterSpacingEm: 0,
  paragraphSpacingPt: 6,
  firstLineIndentEm: 0,
}) as TypographyStyle;

export const DEFAULT_PAGE_SETUP: PageSetup = Object.freeze({ size: 'A4', orientation: 'portrait', marginMm: 20 }) as PageSetup;

export interface BuildInput {
  markdown: string;
  zones?: readonly ZoneDef[];
  meta: DocumentMeta;
  pageSetup?: PageSetup;
  typography?: TypographyStyle;
}

function toZone(id: string, order: number, from: number, to: number, text: string, def?: ZoneDef): Zone {
  const zone: Zone = {
    id,
    order,
    mode: def?.kind === 'callout' ? 'callout' : def?.kind === 'aside' ? 'aside' : 'markdown',
    locked: def?.locked === true,
    aiAllowed: def?.aiEdit === true,
    range: { from, to },
    explicit: Boolean(def),
    blocks: markdownToBlocks(text, `${id}-b`),
  };
  if (def?.label) zone.name = def.label;
  if (def?.style?.columns || def?.style?.marginMm || def?.style?.fontPt) {
    zone.layout = { columns: def.style.columns ?? 1 };
    if (def.style.marginMm) zone.layout.marginOverrideMm = def.style.marginMm;
    if (def.style.fontPt) zone.layout.typographyOverride = { fontPt: def.style.fontPt };
  }
  return zone;
}

export function buildDocumentIR(input: BuildInput): DocumentIR {
  const text = input.markdown.replace(/\r\n?/g, '\n');
  const defs = [...(input.zones ?? [])]
    .filter((z) => z.range.start >= 0 && z.range.end <= text.length && z.range.start < z.range.end)
    .sort((a, b) => a.range.start - b.range.start);
  const zones: Zone[] = [];
  let cursor = 0;
  let implicit = 0;
  const pushImplicit = (from: number, to: number) => {
    const chunk = text.slice(from, to);
    if (chunk.trim() === '') return;
    zones.push(toZone(`body-${implicit++}`, zones.length, from, to, chunk));
  };
  for (const d of defs) {
    if (d.range.start < cursor) continue; // 겹침은 zones.ts가 이미 막는다. 방어적으로 건너뜀.
    pushImplicit(cursor, d.range.start);
    zones.push(toZone(d.id, zones.length, d.range.start, d.range.end, text.slice(d.range.start, d.range.end), d));
    cursor = d.range.end;
  }
  pushImplicit(cursor, text.length);
  return {
    irVersion: IR_VERSION,
    meta: { ...input.meta },
    pageSetup: input.pageSetup ?? { ...DEFAULT_PAGE_SETUP },
    styles: { defaults: { ...(input.typography ?? DEFAULT_TYPOGRAPHY) } },
    headerFooter: { pageNumber: { on: false, format: 'n', position: 'center' } },
    zones,
  };
}

/** content.md(축1 ZIP의 사람이 읽는 원문). 구역 순서대로 블록을 잇는다. */
export function irToMarkdown(ir: DocumentIR): string {
  return [...ir.zones]
    .sort((a, b) => a.order - b.order)
    .map((z) => blocksToMarkdown(z.blocks))
    .filter((s) => s.length > 0)
    .join('\n\n');
}
