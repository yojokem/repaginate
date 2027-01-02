// 0193 (ARCHITECTURE-v2 축1 · 1259): .rpage v2 표준 ZIP 컨테이너 쓰기·읽기. 참조: EPUB OCF 컨테이너(mimetype 첫 항목·무압축).
// - 압축만 풀면 preview.html(브라우저)·content.md(글 편집기)·preview.pdf(있으면)로 열린다.
// - 글의 정본은 content.md, 구역·잠금의 정본은 document.ir.json(범위는 content.md 기준), 조판 설정은 styles.json.
// - 읽기는 1266-클로드B Z-1~Z-9를 따른다: 정해진 다섯 항목만 읽고, preview.*·assets·history는 열지도 실행하지도 않는다.
// - 의존성·네트워크·저장소 0.
import { buildZip, type ZipEntry } from './doc-export/zip';
import { inspectAndOpenZip } from './doc-import/zip-guard';
import { buildDocumentIR } from '../ir/build';
import type { DocumentMeta } from '../ir/types';
import { renderPreviewHtml } from './rpage-preview-html';
import { VALID_PRESETS, MAX_BYTES, FILE_TOO_LARGE_MESSAGE, INVALID_RPAGE_MESSAGE, parseHf, parseLayout, parseMeta, utf8Bytes, type HeaderFooterPrefs, type LayoutPrefs, type PresetId, type RpageExtra, type RpageMeta } from './rpage-io';
import { parseColumns, parseZones } from './zones';

/** 표준값은 ARCHITECTURE-v2 v2.2 §2(1283 확정). 0193 시험 파일에 쓰인 옛 철자 'repagine'도 읽는다. */
export const RPAGE_MIME = 'application/vnd.repaginate.rpage+zip';
const MIME_ACCEPT: readonly string[] = [RPAGE_MIME, 'application/vnd.repagine.rpage+zip'];
export const RPAGE_FORMAT_VERSION = 2;

/** 1266 Z-2 상한. 글은 v1과 같은 2 MB. */
export const RPAGE_V2_LIMITS = Object.freeze({
  archiveBytes: 30 * 1024 * 1024,
  entries: 2_000,
  entryBytes: 16 * 1024 * 1024,
  totalBytes: 64 * 1024 * 1024,
  ratio: 100,
  irBytes: 8 * 1024 * 1024,
  jsonBytes: 256 * 1024,
});
const ALLOWED_ENTRY = /^(mimetype|manifest\.json|document\.ir\.json|content\.md|styles\.json|preview\.html|preview\.pdf|assets\/.*|history\/.*)$/;
const HASHED = ['document.ir.json', 'content.md', 'styles.json'] as const;

export interface RpageV2Input extends RpageExtra {
  preset: PresetId;
  markdown: string;
  layout?: LayoutPrefs;
  meta?: RpageMeta;
  hf?: HeaderFooterPrefs;
  /** 처음 만든 시각(ISO). 다시 저장해도 유지한다 */
  createdAt?: string;
  /** 지금 글과 맞는 PDF가 있을 때만 */
  pdf?: Uint8Array;
}

export interface RpageV2Result extends RpageExtra {
  preset: PresetId;
  markdown: string;
  forwardCompat: boolean;
  layout?: LayoutPrefs;
  meta?: RpageMeta;
  hf?: HeaderFooterPrefs;
  createdAt?: string;
  /** mismatch: 저장된 뒤 내용이 바뀌었거나 해시가 없다. 앱은 경고하고 읽기 전용으로 연다(서명이 아니라 손상 확인용) */
  integrity: 'ok' | 'mismatch';
  /** 이 버전이 읽지 않는 첨부·기록이 들어 있다. 다시 저장하면 빠진다 */
  hasUnread: boolean;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

async function sha256Hex(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function isRpageZip(head: Uint8Array): boolean {
  return head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;
}

/** 글자 종류로만 고른다: 가나가 있으면 ja, 한글이 있으면 ko, 둘 다 없으면 en. */
export function guessLanguage(text: string): DocumentMeta['language'] {
  const kana = (text.match(/[\u3040-\u30ff]/g) ?? []).length;
  const hangul = (text.match(/[\uac00-\ud7a3]/g) ?? []).length;
  return kana > hangul ? 'ja' : hangul > 0 ? 'ko' : 'en';
}

function docTitle(text: string): string {
  const line = text.split('\n').find((l) => l.trim() !== '' && !l.trimStart().startsWith('```')) ?? '';
  return Array.from(line.replace(/^#{1,4}\s+/, '').trim()).slice(0, 200).join('') || 'Repaginate';
}

const PRESET_MARGIN: Record<PresetId, number> = { '2col': 12, outline: 16, report: 20, academic: 25, book: 16, handout: 15 };
const iso = (v: unknown): string | undefined => (typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v)) ? new Date(Date.parse(v)).toISOString() : undefined);

/**
 * 0194 (LOW-1282-3): 글 항목을 deflate로 줄인다. 아래면 무압축으로 둔다(undefined).
 * - 브라우저에 CompressionStream(deflate-raw)이 없을 때, 줄어들지 않을 때
 * - 압축비가 읽기 상한(100)에 가까울 때: 같은 줄이 반복되는 글을 그대로 압축하면 우리 읽기가 압축 폭탄으로 거부한다.
 */
async function deflate(data: Uint8Array): Promise<Uint8Array | undefined> {
  if (typeof CompressionStream !== 'function') return undefined;
  let packed: Uint8Array;
  try {
    const stream = new Blob([data as unknown as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    packed = new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return undefined;
  }
  return packed.length < data.length && data.length / packed.length <= RPAGE_V2_LIMITS.ratio / 2 ? packed : undefined;
}

export async function buildRpageV2(input: RpageV2Input, now: Date = new Date()): Promise<Uint8Array> {
  const { preset, markdown } = input;
  if (utf8Bytes(markdown) > MAX_BYTES) throw new Error(FILE_TOO_LARGE_MESSAGE);
  const zones = parseZones(input.zones, markdown.length);
  const columns = parseColumns(input.columns);
  const layout = parseLayout(input.layout);
  const hf = parseHf(input.hf);
  const meta = parseMeta(input.meta);
  const updatedAt = now.toISOString();
  const createdAt = iso(input.createdAt) ?? updatedAt;
  const language = guessLanguage(markdown);
  const title = docTitle(markdown);
  const pageSetup = { size: preset === 'book' ? ('A5' as const) : ('A4' as const), orientation: 'portrait' as const, marginMm: layout?.marginMm ?? PRESET_MARGIN[preset] };
  const ir = buildDocumentIR({ markdown, zones: zones?.zones, pageSetup, meta: { id: meta?.docId ?? 'doc', title, language, createdAt, updatedAt } });
  if (hf?.header) ir.headerFooter.header = hf.header;
  if (hf?.footerText) ir.headerFooter.footer = hf.footerText;
  ir.headerFooter.pageNumber = { on: hf?.numbering !== 'off', format: hf?.numbering === 'n' ? 'n' : 'n/N', position: 'center' };

  const styles = {
    preset,
    ...(columns ? { columns } : {}),
    ...(layout ? { layout } : {}),
    ...(hf ? { headerFooter: hf } : {}),
    pageSetup,
    // IR이 아직 구분하지 않는 구역 종류(block·box)와 설정 여부를 잃지 않게 함께 둔다.
    ...(zones ? { zones: zones.zones.map((z) => ({ id: z.id, kind: z.kind, ...(z.style ? { style: z.style } : {}) })) } : {}),
  };
  // 0194: 짧은 문단이 아주 많은 글은 IR이 원문의 17배까지 커져 읽기 상한(irBytes)에 걸린다(저장은 되는데 다시 못 여는 파일).
  // 글의 정본은 content.md이므로, 그때는 구역 틀만 두고 블록을 비운다. 구역·잠금·설정은 그대로 남는다.
  let irText = JSON.stringify(ir);
  const irSlim = utf8Bytes(irText) > RPAGE_V2_LIMITS.irBytes;
  if (irSlim) irText = JSON.stringify({ ...ir, zones: ir.zones.map((z) => ({ ...z, blocks: [] })) });
  let preview = renderPreviewHtml(ir, { title, language, columns: columns ?? (preset === '2col' ? 2 : 1) });
  if (utf8Bytes(preview) > RPAGE_V2_LIMITS.entryBytes) {
    preview = renderPreviewHtml({ ...ir, zones: [] }, { title, language, columns: 1 }).replace('</body>', '<p>content.md</p></body>');
  }
  const files: Record<(typeof HASHED)[number], string> = {
    'document.ir.json': irText,
    'content.md': markdown,
    'styles.json': JSON.stringify(styles, null, 2),
  };
  const sha256: Record<string, string> = {};
  for (const name of HASHED) sha256[name] = await sha256Hex(files[name]);
  const manifest = {
    format: 'rpage',
    formatVersion: RPAGE_FORMAT_VERSION,
    app: 'repaginate',
    generator: 'Repaginate web',
    createdAt,
    updatedAt,
    languages: [language],
    defaultLocale: language,
    entryPoints: { html: 'preview.html', markdown: 'content.md', ir: 'document.ir.json', styles: 'styles.json', ...(input.pdf ? { pdf: 'preview.pdf' } : {}) },
    pageSetup,
    ...(irSlim ? { irBlocks: 'omitted' } : {}),
    ...(meta ? { meta } : {}),
    integrity: { algorithm: 'sha256', files: sha256 },
  };
  const texts: Array<readonly [string, string]> = [
    ['manifest.json', JSON.stringify(manifest, null, 2)],
    ['document.ir.json', files['document.ir.json']],
    ['content.md', files['content.md']],
    ['styles.json', files['styles.json']],
    ['preview.html', preview],
  ];
  const enc = new TextEncoder();
  const entries: ZipEntry[] = [['mimetype', RPAGE_MIME]]; // EPUB OCF: 첫 항목·무압축 고정
  for (const [name, body] of texts) {
    const data = enc.encode(body);
    entries.push([name, data, await deflate(data)]);
  }
  if (input.pdf && input.pdf.byteLength <= RPAGE_V2_LIMITS.entryBytes) entries.push(['preview.pdf', input.pdf]);
  return buildZip(entries);
}

function parseJson(text: string): Record<string, unknown> {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    throw new Error(INVALID_RPAGE_MESSAGE);
  }
  if (!isObj(v)) throw new Error(INVALID_RPAGE_MESSAGE);
  return v;
}

/** IR의 직접 만든 구역 + styles.json의 종류·설정을 앱의 DocZones로 되돌린다. 마지막 정화는 parseZones가 맡는다. */
function readZones(ir: Record<string, unknown>, styles: Record<string, unknown>, textLength: number) {
  const extra = new Map<unknown, Record<string, unknown>>();
  for (const s of Array.isArray(styles.zones) ? styles.zones.slice(0, 64) : []) if (isObj(s)) extra.set(s.id, s);
  const kindOf = (mode: unknown): string => (mode === 'callout' || mode === 'aside' ? mode : 'block');
  const raw = (Array.isArray(ir.zones) ? ir.zones.slice(0, 1_000) : []).filter((z): z is Record<string, unknown> => isObj(z) && z.explicit === true);
  const zones = raw.map((z) => {
    const s = extra.get(z.id);
    const r = isObj(z.range) ? z.range : {};
    const lay = isObj(z.layout) ? z.layout : undefined;
    const typo = lay && isObj(lay.typographyOverride) ? lay.typographyOverride : undefined;
    return {
      id: z.id,
      kind: s?.kind ?? kindOf(z.mode),
      range: { start: r.from, end: r.to },
      label: z.name,
      locked: z.locked,
      aiEdit: z.aiAllowed,
      style: s ? s.style : lay ? { columns: lay.columns, marginMm: lay.marginOverrideMm, fontPt: typo?.fontPt } : undefined,
    };
  });
  return parseZones({ version: 1, zones }, textLength);
}

export async function parseRpageV2(bytes: Uint8Array): Promise<RpageV2Result> {
  const L = RPAGE_V2_LIMITS;
  const zip = inspectAndOpenZip(bytes, {
    maxArchiveBytes: L.archiveBytes,
    maxEntryCount: L.entries,
    maxEntryUncompressedBytes: L.entryBytes,
    maxTotalUncompressedBytes: L.totalBytes,
    maxCompressionRatio: L.ratio,
  });
  const entries = zip.listEntries();
  for (const e of entries) {
    // Z-1: 유닉스 심링크(0xA000) 거부. Z-3: 로컬 헤더 이름이 목록과 다르면 거부.
    if (((e.externalAttributes >>> 16) & 0xf000) === 0xa000) throw new Error(INVALID_RPAGE_MESSAGE);
    if (ALLOWED_ENTRY.test(e.name) && !zip.localNameMatches(e.name)) throw new Error(INVALID_RPAGE_MESSAGE);
  }
  const read = (name: string, cap: number): Promise<string> => {
    if (!zip.hasEntry(name)) throw new Error(INVALID_RPAGE_MESSAGE);
    return zip.extractTextPart(name, cap);
  };
  if (entries[0]?.name !== 'mimetype' || entries[0].compressionMethod !== 0) throw new Error(INVALID_RPAGE_MESSAGE);
  if (!MIME_ACCEPT.includes((await read('mimetype', 128)).trim())) throw new Error(INVALID_RPAGE_MESSAGE);
  const manifest = parseJson(await read('manifest.json', L.jsonBytes));
  const version = manifest.formatVersion;
  if (manifest.format !== 'rpage' || manifest.app !== 'repaginate') throw new Error(INVALID_RPAGE_MESSAGE);
  if (typeof version !== 'number' || !Number.isInteger(version) || version < RPAGE_FORMAT_VERSION) throw new Error(INVALID_RPAGE_MESSAGE);

  const text: Record<(typeof HASHED)[number], string> = {
    'content.md': await read('content.md', MAX_BYTES),
    'styles.json': await read('styles.json', L.jsonBytes),
    'document.ir.json': await read('document.ir.json', L.irBytes),
  };
  const sums = isObj(manifest.integrity) && isObj(manifest.integrity.files) ? manifest.integrity.files : {};
  let integrity: RpageV2Result['integrity'] = 'ok';
  for (const name of HASHED) {
    if (!Object.hasOwn(sums, name) || sums[name] !== (await sha256Hex(text[name]))) integrity = 'mismatch';
  }
  const markdown = text['content.md'];
  const styles = parseJson(text['styles.json']);
  const zones = readZones(parseJson(text['document.ir.json']), styles, markdown.length);
  const layout = parseLayout(styles.layout);
  const hf = parseHf(styles.headerFooter);
  const columns = parseColumns(styles.columns);
  const meta = parseMeta(manifest.meta);
  const createdAt = iso(manifest.createdAt);
  return {
    preset: typeof styles.preset === 'string' && VALID_PRESETS.has(styles.preset as PresetId) ? (styles.preset as PresetId) : '2col',
    markdown,
    forwardCompat: version > RPAGE_FORMAT_VERSION,
    ...(layout ? { layout } : {}),
    ...(meta ? { meta } : {}),
    ...(hf ? { hf } : {}),
    ...(zones ? { zones } : {}),
    ...(columns ? { columns } : {}),
    ...(createdAt ? { createdAt } : {}),
    integrity,
    hasUnread: entries.some((e) => /^(assets|history)\/./.test(e.name)),
  };
}

/** v2로 만들어 내려받는다. */
export async function exportRpageV2(input: RpageV2Input): Promise<void> {
  const bytes = await buildRpageV2(input);
  const url = URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type: RPAGE_MIME }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `repaginate-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.rpage`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000); // v1과 같은 Safari 0바이트 방지(#244)
}
