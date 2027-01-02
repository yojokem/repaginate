import { MAX_CLIPBOARD_HTML_CHARS, clipboardHtmlToMarkdown } from './paste-html';
import { parseColumns, parseZones, type DocZones, type ZoneColumns } from './zones';
// 로컬 .rpage · .md · .txt 파일 저장/불러오기 방어 유틸 (#282 + #296 정합)
// - 저장 필드 정본: schemaVersion: 1, app: "repaginate", preset, markdown, updatedAt
// - 불러오기 시 markdown ?? source 하위호환 (#245 → #296)
// - 파일 크기 상한 2 MB 통일 (#296 · 모바일 메모리 방어 · Phase 2 R2 2 MB 정합)
/** 0079 (808·810 §8-a): 무료 3종 + Pro 프리미엄 3종. 저장·불러오기는 6종 id를 보존하고, 렌더는 resolvePreset fallback(게이트 1곳). */
export type FreePresetId = '2col' | 'outline' | 'report';
export type ProPresetId = 'academic' | 'book' | 'handout';
export type PresetId = FreePresetId | ProPresetId;

/** 298 #4 P5 프리셋 미세조정 — 3단 고정값만 (스키마 1 선택 필드, 기존 파일·파서 호환) */
export type MarginMm = 12 | 15 | 20;
export type FontPt = 9.5 | 10 | 10.5;
export interface LayoutPrefs {
  marginMm: MarginMm;
  fontPt: FontPt;
}
export const VALID_MARGIN_MM: readonly MarginMm[] = [12, 15, 20];
export const VALID_FONT_PT: readonly FontPt[] = [9.5, 10, 10.5];

/** 0078 정의 · 0081: presets.ts에서 rpage-io로 옮김(.rpage 왕복 검증과 렌더가 같은 정화 규칙을 쓴다). */
export type PageNumbering = 'off' | 'n' | 'n/total';
export interface HeaderFooterPrefs {
  header?: string;
  footerText?: string;
  numbering?: PageNumbering;
}
export const MAX_HF_CHARS = 60;

/** 문자열만, 제어문자·줄바꿈 제거, 앞뒤 공백 제거, 코드포인트 60자 상한. 비면 undefined. */
export function sanitizeHfText(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  // eslint-disable-next-line no-control-regex
  const cleaned = v.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
  const out = Array.from(cleaned).slice(0, MAX_HF_CHARS).join('');
  return out.length > 0 ? out : undefined;
}

export const VALID_NUMBERING: readonly PageNumbering[] = ['off', 'n', 'n/total'];

/** 0081: 허용값 밖은 버린다(에러 아님). 남는 값이 하나도 없으면 undefined. */
export function parseHf(v: unknown): HeaderFooterPrefs | undefined {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const out: HeaderFooterPrefs = {};
  const header = sanitizeHfText(o.header);
  if (header) out.header = header;
  const footerText = sanitizeHfText(o.footerText);
  if (footerText) out.footerText = footerText;
  if (typeof o.numbering === 'string' && (VALID_NUMBERING as readonly string[]).includes(o.numbering)) {
    out.numbering = o.numbering as PageNumbering;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * 0038 (530 §4-1 · 533 H): v0.3 대비 무파괴 예약 자리. v0.2는 만들지도 보여주지도 않고,
 * 불러온 파일에 유효한 값이 있으면 저장 왕복에서 잃지 않게만 한다. 모르는 키·잘못된 값은 버린다(에러 아님).
 */
export interface RpageMeta {
  docId?: string;
  rev?: number;
}
const DOC_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function parseMeta(v: unknown): RpageMeta | undefined {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const out: RpageMeta = {};
  if (typeof o.docId === 'string' && DOC_ID_RE.test(o.docId)) out.docId = o.docId;
  if (typeof o.rev === 'number' && Number.isSafeInteger(o.rev) && o.rev >= 0) out.rev = o.rev;
  return out.docId !== undefined || out.rev !== undefined ? out : undefined;
}

export interface RpageV1 {
  schemaVersion: 1;
  app: 'repaginate';
  preset: PresetId;
  markdown: string;
  updatedAt: string;
  layout?: LayoutPrefs;
  meta?: RpageMeta;
  /** 0081 v2: 머리글/바닥글/쪽번호. 무료·Pro 모두 렌더 반영(842 §3), 무료는 하단 표기 유지. */
  hf?: HeaderFooterPrefs;
  /** 1251 배선 A: 자유 구역. 선택 필드라 schemaVersion은 1 그대로이고, 이 필드를 모르는 이전 버전은 무시한다. */
  zones?: DocZones;
  /** 1251 배선 B: 문서 단 수(1~4). 없으면 프리셋 기본 */
  columns?: ZoneColumns;
}

/** 1251: 구역 관련 선택 필드 묶음. */
export interface RpageExtra {
  zones?: DocZones;
  columns?: ZoneColumns;
}

function parseExtra(o: { zones?: unknown; columns?: unknown } | undefined, textLength: number): RpageExtra {
  const zones = parseZones(o?.zones, textLength);
  const columns = parseColumns(o?.columns);
  return { ...(zones ? { zones } : {}), ...(columns ? { columns } : {}) };
}

/** 모르는 값·범위 밖 값은 버린다(에러 아님). 두 값이 모두 유효할 때만 LayoutPrefs를 돌려준다. */
export function parseLayout(v: unknown): LayoutPrefs | undefined {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const m = o.marginMm;
  const f = o.fontPt;
  if (typeof m !== 'number' || !(VALID_MARGIN_MM as readonly number[]).includes(m)) return undefined;
  if (typeof f !== 'number' || !(VALID_FONT_PT as readonly number[]).includes(f)) return undefined;
  return { marginMm: m as MarginMm, fontPt: f as FontPt };
}

export const VALID_PRESETS: ReadonlySet<PresetId> = new Set<PresetId>(['2col', 'outline', 'report', 'academic', 'book', 'handout']);
export const MAX_BYTES = 2 * 1024 * 1024; // 2 MB 상한 (브라우저 프리징 방지)
export const MAX_FILE_BYTES = MAX_BYTES;

export const INVALID_RPAGE_MESSAGE = '손상되었거나 지원하지 않는 .rpage 형식입니다.';
export const FILE_TOO_LARGE_MESSAGE = '파일 크기는 2MB 이하만 지원합니다.';
export const FILE_TOO_LARGE_V2_MESSAGE = '.rpage 파일이 너무 커서 열 수 없어요. 지금 원문은 그대로 있어요.';
/** 0032 LOW-510-1: 저장 실패 전용 문구(복구 버튼 없음). 원문은 그대로라는 점을 함께 알린다. */
export const SAVE_TOO_LARGE_MESSAGE = '.rpage는 2MB까지 저장할 수 있어요. 원문을 줄여 다시 저장해 주세요. 지금 원문은 그대로 있어요.';
export const SAVE_FAILED_MESSAGE = '.rpage를 저장하지 못했어요. 지금 원문은 그대로 있어요.';

export function saveFailMessage(err: unknown): string {
  return err instanceof Error && err.message === FILE_TOO_LARGE_MESSAGE ? SAVE_TOO_LARGE_MESSAGE : SAVE_FAILED_MESSAGE;
}

/** UTF-8 바이트 길이 (TextEncoder, 서로게이트 쌍 포함 정확) */
export function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

/** 0031: 메모장 등이 붙이는 UTF-8 BOM(U+FEFF) 1개를 앞에서 제거한다. */
function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

interface ParsedRpage extends RpageExtra {
  preset: PresetId;
  markdown: string;
  /** schemaVersion > 1 — 상위 버전 포워드 호환으로 불러온 경우 true (#245 규칙 3) */
  forwardCompat: boolean;
  /** 유효할 때만 존재 (298 #4 P5) */
  layout?: LayoutPrefs;
  /** 유효할 때만 존재 (0038) */
  meta?: RpageMeta;
  /** 유효할 때만 존재 (0081) */
  hf?: HeaderFooterPrefs;
}

/** .rpage JSON 본문을 검증·해석한다. */
export function parseRpage(json: string, opts: { skipSizeCheck?: boolean } = {}): ParsedRpage {
  // 0031: 문자열 경로(붙여넣기·테스트)도 파일 경로와 같은 2 MB 상한을 적용한다.
  // 0032 LOW-511-3: 파일 경로는 file.size로 이미 검사함. 깨진 바이트의 U+FFFD 치환으로 문자열이 커져도 크기 문구를 띄우지 않는다.
  if (!opts.skipSizeCheck && utf8Bytes(json) > MAX_BYTES) throw new Error(FILE_TOO_LARGE_MESSAGE);
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripBom(json));
  } catch {
    throw new Error(INVALID_RPAGE_MESSAGE);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(INVALID_RPAGE_MESSAGE);
  }
  const p = parsed as Record<string, unknown>;
  if (p.app !== 'repaginate') throw new Error(INVALID_RPAGE_MESSAGE);

  const version = p.schemaVersion;
  if (typeof version !== 'number' || !Number.isFinite(version) || version < 1) {
    throw new Error(INVALID_RPAGE_MESSAGE);
  }
  const forwardCompat = version > 1;

  // #296 하위호환: 신규 저장은 markdown, 구버전(#245) 파일은 source 필드를 읽는다.
  const markdown = typeof p.markdown === 'string' ? p.markdown : typeof p.source === 'string' ? p.source : null;
  if (markdown === null) throw new Error(INVALID_RPAGE_MESSAGE);

  // #245 규칙 2: 알 수 없는 preset 값은 '2col'로 안전 폴백
  const preset = typeof p.preset === 'string' && VALID_PRESETS.has(p.preset as PresetId)
    ? (p.preset as PresetId)
    : '2col';

  const out: ParsedRpage = { preset, markdown, forwardCompat };
  const layout = parseLayout(p.layout);
  if (layout) out.layout = layout;
  const meta = parseMeta(p.meta);
  if (meta) out.meta = meta;
  const hf = parseHf(p.hf);
  if (hf) out.hf = hf;
  return Object.assign(out, parseExtra(p, markdown.length));
}

export function buildRpagePayload(
  preset: PresetId,
  markdown: string,
  layout?: LayoutPrefs,
  meta?: RpageMeta,
  hf?: HeaderFooterPrefs,
  extra?: RpageExtra,
): RpageV1 {
  const payload: RpageV1 = {
    schemaVersion: 1,
    app: 'repaginate',
    preset,
    markdown,
    updatedAt: new Date().toISOString(),
  };
  const valid = parseLayout(layout);
  if (valid) payload.layout = valid;
  const m = parseMeta(meta);
  if (m) payload.meta = m;
  const h = parseHf(hf);
  if (h) payload.hf = h;
  return Object.assign(payload, parseExtra(extra, markdown.length));
}

/** 0031: 직렬화 결과가 2 MB를 넘으면 내려받기 전에 거부한다(불러오기 상한과 대칭). */
export function serializeRpage(
  preset: PresetId,
  markdown: string,
  layout?: LayoutPrefs,
  meta?: RpageMeta,
  hf?: HeaderFooterPrefs,
  extra?: RpageExtra,
): string {
  const json = JSON.stringify(buildRpagePayload(preset, markdown, layout, meta, hf, extra));
  if (utf8Bytes(json) > MAX_BYTES) throw new Error(FILE_TOO_LARGE_MESSAGE);
  return json;
}

export function exportRpage(
  preset: PresetId,
  markdown: string,
  layout?: LayoutPrefs,
  meta?: RpageMeta,
  hf?: HeaderFooterPrefs,
  extra?: RpageExtra,
): void {
  const json = serializeRpage(preset, markdown, layout, meta, hf, extra);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const a = document.createElement('a');
  a.href = url;
  a.download = `repaginate-${stamp}.rpage`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000); // Safari 즉시 해제 시 0바이트 다운로드 방지 (#244)
}

export interface ImportedFile extends RpageExtra {
  preset?: PresetId;
  markdown: string;
  layout?: LayoutPrefs;
  meta?: RpageMeta;
  hf?: HeaderFooterPrefs;
  /** 0193: .rpage v2에서만 */
  createdAt?: string;
  integrity?: 'ok' | 'mismatch';
  hasUnread?: boolean;
}

export async function importLocalFile(file: File): Promise<ImportedFile> {
  if (file.name.toLowerCase().endsWith('.rpage')) {
    // 0193 (축1): 첫 4바이트로 v2(ZIP)와 v1(JSON)을 가른다. v1 경로는 아래 그대로.
    const v2 = await import('./rpage-v2');
    if (v2.isRpageZip(new Uint8Array(await file.slice(0, 4).arrayBuffer()))) {
      if (file.size > v2.RPAGE_V2_LIMITS.archiveBytes) throw new Error(FILE_TOO_LARGE_V2_MESSAGE);
      try {
        return await v2.parseRpageV2(new Uint8Array(await file.arrayBuffer()));
      } catch (err) {
        // ZIP 보호 장치의 내부 오류 코드를 화면에 그대로 내보내지 않는다.
        throw new Error(err instanceof Error && err.message === 'INPUT_TOO_LARGE' ? FILE_TOO_LARGE_V2_MESSAGE : INVALID_RPAGE_MESSAGE);
      }
    }
  }
  if (file.size > MAX_BYTES) throw new Error(FILE_TOO_LARGE_MESSAGE);
  const text = await file.text();
  if (file.name.toLowerCase().endsWith('.rpage')) {
    // 0031: 유효한 layout은 버리지 않고 돌려준다(298 #4 P5 왕복 보존). 0081: 호출부(app.ts)가 layout·hf를 조판·저장에 반영.
    const { preset, markdown, layout, meta, hf, zones, columns } = parseRpage(text, { skipSizeCheck: true });
    return { preset, markdown, ...(layout ? { layout } : {}), ...(meta ? { meta } : {}), ...(hf ? { hf } : {}), ...(zones ? { zones } : {}), ...(columns ? { columns } : {}) };
  }
  const decoded = decodePlainText(new Uint8Array(await file.arrayBuffer()));
  if (isHtmlFileName(file.name)) return { markdown: htmlFileToMarkdown(decoded) }; // 0172(가칭)
  return { markdown: decoded }; // .md / .txt 직통 (0091)
}

/** 0172(가칭): .html·.htm 파일 열기. 붙여넣기(0046 paste-html)와 같은 비활성 파서로 본문 글만 옮긴다. */
export const HTML_FILE_TOO_LARGE_MESSAGE = 'HTML 파일은 글자 수 512,000자까지 열 수 있어요. 지금 원문은 그대로 있어요.';
export const HTML_FILE_EMPTY_MESSAGE = 'HTML 파일에서 옮길 본문을 찾지 못했어요. 지금 원문은 그대로 있어요.';

export function isHtmlFileName(name: string): boolean {
  return /\.html?$/i.test(name);
}

export function htmlFileToMarkdown(html: string): string {
  if (html.length > MAX_CLIPBOARD_HTML_CHARS) throw new Error(HTML_FILE_TOO_LARGE_MESSAGE);
  const md = clipboardHtmlToMarkdown(html).trim();
  if (!md) throw new Error(HTML_FILE_EMPTY_MESSAGE);
  return md;
}

/**
 * 0091: .md/.txt 원문 디코딩. UTF-16 BOM(FF FE / FE FF)이면 그 인코딩으로 읽고, 아니면 UTF-8(BOM 1개 제거).
 * 줄바꿈 CRLF·CR은 LF로 맞춘다(.rpage 원문은 왕복 보존을 위해 건드리지 않는다).
 */
export function decodePlainText(bytes: Uint8Array): string {
  let text: string;
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    text = new TextDecoder('utf-16le').decode(bytes.subarray(2));
  } else if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    text = new TextDecoder('utf-16be').decode(bytes.subarray(2));
  } else {
    text = stripBom(new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes));
  }
  return text.replace(/\r\n?/g, '\n');
}
