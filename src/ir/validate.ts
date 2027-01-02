/**
 * 0190 · 축2: 바깥에서 들어온 IR(.rpage v2 document.ir.json 등)을 믿지 않고 다시 세운다.
 * 참조 패턴: JSON Schema 화이트리스트 검증 · ProseMirror Node.check(허용 노드만).
 * - 모르는 키는 버리고, 형식이 틀린 값은 기본값으로 바꾸거나 그 항목을 버린다(전체 실패 대신 관대한 복구).
 * - 상한: 구역 64 · 구역당 블록 2,000 · 문서 블록 10,000 · 인라인 글자 합 1,000,000 · 표 200×20.
 * - 링크는 http·https·mailto만 남긴다. 그 밖의 주소는 글자로 강등한다.
 */
import { safeHref } from './markdown';
import { DEFAULT_PAGE_SETUP, DEFAULT_TYPOGRAPHY } from './build';
import {
  IR_VERSION,
  type Block,
  type BlockType,
  type DocumentIR,
  type Inline,
  type InlineMark,
  type ListItem,
  type PageSetup,
  type TypographyStyle,
  type Zone,
  type ZoneLayout,
  type ZoneMode,
} from './types';

export const IR_LIMITS = Object.freeze({
  zones: 64,
  blocksPerZone: 2000,
  blocksTotal: 10000,
  textChars: 1_000_000,
  tableRows: 200,
  tableCols: 20,
  listItems: 1000,
  inlinesPerRun: 2000,
  titleChars: 200,
});

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const BLOCK_TYPES = new Set<BlockType>(['paragraph', 'heading', 'list', 'table', 'code', 'quote', 'rule', 'pagebreak']);
const MARKS = new Set<InlineMark>(['bold', 'italic', 'code', 'link', 'footnote']);
const MODES = new Set<ZoneMode>(['text', 'markdown', 'table', 'code', 'callout', 'aside']);
const SIZES = new Set(['A4', 'Letter', 'A5', 'B5']);

export interface IrIssue {
  path: string;
  reason: string;
}
export interface IrParseResult {
  ok: boolean;
  ir: DocumentIR | null;
  issues: IrIssue[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : d);
const str = (v: unknown, max: number, d = '') => (typeof v === 'string' ? Array.from(v).slice(0, max).join('') : d);
// eslint-disable-next-line no-control-regex
const clean = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');

class Budget {
  chars = 0;
  blocks = 0;
  constructor(readonly issues: IrIssue[]) {}
  text(v: unknown, path: string): string {
    if (typeof v !== 'string') return '';
    const left = IR_LIMITS.textChars - this.chars;
    if (left <= 0) {
      this.issues.push({ path, reason: 'text-budget' });
      return '';
    }
    const t = clean(v.length > left ? v.slice(0, left) : v);
    this.chars += t.length;
    return t;
  }
}

function inlines(v: unknown, path: string, b: Budget): Inline[] {
  if (!Array.isArray(v)) return [];
  const out: Inline[] = [];
  for (const [k, raw] of v.slice(0, IR_LIMITS.inlinesPerRun).entries()) {
    if (!isObj(raw)) continue;
    const text = b.text(raw.text, `${path}[${k}]`);
    if (!text) continue;
    const marks = Array.isArray(raw.marks) ? [...new Set(raw.marks.filter((m): m is InlineMark => MARKS.has(m as InlineMark)))] : [];
    const item: Inline = { text };
    if (marks.includes('link')) {
      const href = typeof raw.href === 'string' ? safeHref(raw.href) : null;
      if (href) item.href = href;
      else {
        b.issues.push({ path: `${path}[${k}].href`, reason: 'unsafe-link' });
        marks.splice(marks.indexOf('link'), 1);
      }
    }
    if (marks.length) item.marks = marks;
    out.push(item);
  }
  return out;
}

function block(raw: unknown, path: string, b: Budget, fallbackId: string): Block | null {
  if (!isObj(raw) || !BLOCK_TYPES.has(raw.type as BlockType)) {
    b.issues.push({ path, reason: 'unknown-block' });
    return null;
  }
  const type = raw.type as BlockType;
  const id = typeof raw.id === 'string' && ID_RE.test(raw.id) ? raw.id : fallbackId;
  const out: Block = { id, type };
  if (type === 'paragraph' || type === 'quote') out.inlines = inlines(raw.inlines, `${path}.inlines`, b);
  if (type === 'heading') {
    out.level = Math.round(num(raw.level, 1, 4, 1));
    out.inlines = inlines(raw.inlines, `${path}.inlines`, b);
  }
  if (type === 'code') {
    out.code = b.text(raw.code, `${path}.code`);
    const lang = str(raw.lang, 32);
    if (/^[A-Za-z0-9_+-]{1,32}$/.test(lang)) out.lang = lang;
  }
  if (type === 'list') {
    out.ordered = raw.ordered === true;
    const items: ListItem[] = [];
    for (const [k, it] of (Array.isArray(raw.items) ? raw.items : []).slice(0, IR_LIMITS.listItems).entries()) {
      if (!isObj(it)) continue;
      const li: ListItem = { inlines: inlines(it.inlines, `${path}.items[${k}]`, b), depth: Math.round(num(it.depth, 0, 5, 0)) };
      if (typeof it.checked === 'boolean' && !out.ordered) li.checked = it.checked;
      items.push(li);
    }
    out.items = items;
  }
  if (type === 'table') {
    const rows = (Array.isArray(raw.rows) ? raw.rows : []).slice(0, IR_LIMITS.tableRows);
    if ((Array.isArray(raw.rows) ? raw.rows.length : 0) > IR_LIMITS.tableRows) b.issues.push({ path, reason: 'table-rows-cut' });
    out.rows = rows.map((r, ri) =>
      (Array.isArray(r) ? r : []).slice(0, IR_LIMITS.tableCols).map((c, ci) => inlines(c, `${path}.rows[${ri}][${ci}]`, b)),
    );
    const cols = Math.max(0, ...out.rows.map((r) => r.length));
    const al = Array.isArray(raw.align) ? raw.align : [];
    out.align = Array.from({ length: cols }, (_, c) => (al[c] === 'left' || al[c] === 'center' || al[c] === 'right' ? al[c] : null));
  }
  return out;
}

function layout(v: unknown): ZoneLayout | undefined {
  if (!isObj(v)) return undefined;
  const c = v.columns;
  const out: ZoneLayout = { columns: c === 2 || c === 3 || c === 4 ? c : 1 };
  if (typeof v.columnGapMm === 'number') out.columnGapMm = num(v.columnGapMm, 0, 30, 5);
  if (v.columnRule === true) out.columnRule = true;
  if (typeof v.marginOverrideMm === 'number') out.marginOverrideMm = num(v.marginOverrideMm, 5, 50, 20);
  if (isObj(v.typographyOverride)) {
    const t = typography(v.typographyOverride, true);
    if (Object.keys(t).length) out.typographyOverride = t;
  }
  return out;
}

function typography(v: unknown, partial: true): Partial<TypographyStyle>;
function typography(v: unknown, partial?: false): TypographyStyle;
function typography(v: unknown, partial = false): Partial<TypographyStyle> {
  const o = isObj(v) ? v : {};
  const d = DEFAULT_TYPOGRAPHY;
  const pick = (k: keyof TypographyStyle, lo: number, hi: number) => (partial && typeof o[k] !== 'number' ? undefined : num(o[k], lo, hi, d[k]));
  const out: Partial<TypographyStyle> = {
    fontPt: pick('fontPt', 6, 36),
    lineHeight: pick('lineHeight', 1, 3),
    letterSpacingEm: pick('letterSpacingEm', -0.1, 0.5),
    paragraphSpacingPt: pick('paragraphSpacingPt', 0, 48),
    firstLineIndentEm: pick('firstLineIndentEm', 0, 4),
  };
  for (const k of Object.keys(out) as (keyof TypographyStyle)[]) if (out[k] === undefined) delete out[k];
  return out;
}

function pageSetup(v: unknown): PageSetup {
  const o = isObj(v) ? v : {};
  let size: PageSetup['size'] = DEFAULT_PAGE_SETUP.size;
  if (typeof o.size === 'string' && SIZES.has(o.size)) size = o.size as PageSetup['size'];
  else if (isObj(o.size)) size = { widthMm: num(o.size.widthMm, 50, 600, 210), heightMm: num(o.size.heightMm, 50, 600, 297) };
  return { size, orientation: o.orientation === 'landscape' ? 'landscape' : 'portrait', marginMm: num(o.marginMm, 5, 50, 20) };
}

export function parseDocumentIR(raw: unknown): IrParseResult {
  const issues: IrIssue[] = [];
  if (!isObj(raw) || raw.irVersion !== IR_VERSION) return { ok: false, ir: null, issues: [{ path: 'irVersion', reason: 'unsupported' }] };
  const b = new Budget(issues);
  const m = isObj(raw.meta) ? raw.meta : {};
  const lang = m.language === 'en' || m.language === 'ja' ? m.language : 'ko';
  const iso = (v: unknown) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? new Date(Date.parse(v)).toISOString() : new Date(0).toISOString());
  const zonesRaw = Array.isArray(raw.zones) ? raw.zones : [];
  if (zonesRaw.length > IR_LIMITS.zones) issues.push({ path: 'zones', reason: 'zones-cut' });
  const seen = new Set<string>();
  const zones: Zone[] = [];
  const rawOrder = new Map<Zone, number>();
  for (const [zi, z] of zonesRaw.slice(0, IR_LIMITS.zones).entries()) {
    if (!isObj(z)) continue;
    let id = typeof z.id === 'string' && ID_RE.test(z.id) ? z.id : `z${zi}`;
    if (seen.has(id)) id = `${id}-${zi}`;
    seen.add(id);
    const blocksRaw = Array.isArray(z.blocks) ? z.blocks : [];
    const blocks: Block[] = [];
    for (const [bi, br] of blocksRaw.slice(0, IR_LIMITS.blocksPerZone).entries()) {
      if (b.blocks >= IR_LIMITS.blocksTotal) {
        issues.push({ path: `zones[${zi}]`, reason: 'blocks-budget' });
        break;
      }
      const bl = block(br, `zones[${zi}].blocks[${bi}]`, b, `${id}-b${bi}`);
      if (bl) {
        blocks.push(bl);
        b.blocks++;
      }
    }
    const r = isObj(z.range) ? z.range : {};
    const from = Math.round(num(r.from, 0, Number.MAX_SAFE_INTEGER, 0));
    const zone: Zone = {
      id,
      order: zones.length,
      mode: MODES.has(z.mode as ZoneMode) ? (z.mode as ZoneMode) : 'markdown',
      locked: z.locked === true,
      aiAllowed: z.aiAllowed === true,
      range: { from, to: Math.max(from, Math.round(num(r.to, 0, Number.MAX_SAFE_INTEGER, from))) },
      explicit: z.explicit === true,
      blocks,
    };
    const name = clean(str(z.name, 40)).trim();
    if (name) zone.name = name;
    const lay = layout(z.layout);
    if (lay) zone.layout = lay;
    rawOrder.set(zone, num(z.order, -1e9, 1e9, zi));
    zones.push(zone);
  }
  // 원래 order 순서를 지키되(같으면 배열 순서) 0..n-1로 다시 매긴다.
  zones.sort((a, c) => (rawOrder.get(a) ?? 0) - (rawOrder.get(c) ?? 0));
  zones.forEach((z, i) => (z.order = i));
  const hf = isObj(raw.headerFooter) ? raw.headerFooter : {};
  const pn = isObj(hf.pageNumber) ? hf.pageNumber : {};
  const ir: DocumentIR = {
    irVersion: IR_VERSION,
    meta: {
      id: typeof m.id === 'string' && ID_RE.test(m.id) ? m.id : 'doc',
      title: clean(str(m.title, IR_LIMITS.titleChars)),
      language: lang,
      createdAt: iso(m.createdAt),
      updatedAt: iso(m.updatedAt),
    },
    pageSetup: pageSetup(raw.pageSetup),
    styles: { defaults: typography(isObj(raw.styles) ? raw.styles.defaults : undefined) },
    headerFooter: {
      ...(typeof hf.header === 'string' && hf.header.trim() ? { header: clean(str(hf.header, 200)) } : {}),
      ...(typeof hf.footer === 'string' && hf.footer.trim() ? { footer: clean(str(hf.footer, 200)) } : {}),
      pageNumber: {
        on: pn.on === true,
        format: pn.format === 'n/N' ? 'n/N' : 'n',
        position: pn.position === 'left' || pn.position === 'right' ? pn.position : 'center',
      },
    },
    zones,
  };
  return { ok: true, ir, issues };
}
