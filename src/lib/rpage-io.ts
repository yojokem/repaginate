// 로컬 .rpage · .md · .txt 파일 저장/불러오기 방어 유틸 (#282 + #296 정합)
// - 저장 필드 정본: schemaVersion: 1, app: "repaginate", preset, markdown, updatedAt
// - 불러오기 시 markdown ?? source 하위호환 (#245 → #296)
// - 파일 크기 상한 2 MB 통일 (#296 · 모바일 메모리 방어 · Phase 2 R2 2 MB 정합)
export type PresetId = '2col' | 'outline' | 'report';

/** 298 #4 P5 프리셋 미세조정 — 3단 고정값만 (스키마 1 선택 필드, 기존 파일·파서 호환) */
export type MarginMm = 12 | 15 | 20;
export type FontPt = 9.5 | 10 | 10.5;
export interface LayoutPrefs {
  marginMm: MarginMm;
  fontPt: FontPt;
}
export const VALID_MARGIN_MM: readonly MarginMm[] = [12, 15, 20];
export const VALID_FONT_PT: readonly FontPt[] = [9.5, 10, 10.5];

export interface RpageV1 {
  schemaVersion: 1;
  app: 'repaginate';
  preset: PresetId;
  markdown: string;
  updatedAt: string;
  layout?: LayoutPrefs;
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

export const VALID_PRESETS: ReadonlySet<PresetId> = new Set<PresetId>(['2col', 'outline', 'report']);
export const MAX_BYTES = 2 * 1024 * 1024; // 2 MB 상한 (브라우저 프리징 방지)
export const MAX_FILE_BYTES = MAX_BYTES;

export const INVALID_RPAGE_MESSAGE = '손상되었거나 지원하지 않는 .rpage 형식입니다.';
export const FILE_TOO_LARGE_MESSAGE = '파일 크기는 2MB 이하만 지원합니다.';

interface ParsedRpage {
  preset: PresetId;
  markdown: string;
  /** schemaVersion > 1 — 상위 버전 포워드 호환으로 불러온 경우 true (#245 규칙 3) */
  forwardCompat: boolean;
  /** 유효할 때만 존재 (298 #4 P5) */
  layout?: LayoutPrefs;
}

/** .rpage JSON 본문을 검증·해석한다. */
export function parseRpage(json: string): ParsedRpage {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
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

  const layout = parseLayout(p.layout);
  return layout ? { preset, markdown, forwardCompat, layout } : { preset, markdown, forwardCompat };
}

export function buildRpagePayload(preset: PresetId, markdown: string, layout?: LayoutPrefs): RpageV1 {
  const payload: RpageV1 = {
    schemaVersion: 1,
    app: 'repaginate',
    preset,
    markdown,
    updatedAt: new Date().toISOString(),
  };
  const valid = parseLayout(layout);
  if (valid) payload.layout = valid;
  return payload;
}

export function exportRpage(preset: PresetId, markdown: string, layout?: LayoutPrefs): void {
  const payload = buildRpagePayload(preset, markdown, layout);
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json;charset=utf-8' });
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

export async function importLocalFile(file: File): Promise<{ preset?: PresetId; markdown: string }> {
  if (file.size > MAX_BYTES) throw new Error(FILE_TOO_LARGE_MESSAGE);
  const text = await file.text();
  if (file.name.toLowerCase().endsWith('.rpage')) {
    const { preset, markdown } = parseRpage(text);
    return { preset, markdown };
  }
  return { markdown: text }; // .md / .txt 직통
}
