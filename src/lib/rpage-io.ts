// 로컬 .rpage · .md · .txt 파일 저장/불러오기 방어 유틸 (#282 + #296 정합)
// - 저장 필드 정본: schemaVersion: 1, app: "repaginate", preset, markdown, updatedAt
// - 불러오기 시 markdown ?? source 하위호환 (#245 → #296)
// - 파일 크기 상한 2 MB 통일 (#296 · 모바일 메모리 방어 · Phase 2 R2 2 MB 정합)
export type PresetId = '2col' | 'outline' | 'report';

export interface RpageV1 {
  schemaVersion: 1;
  app: 'repaginate';
  preset: PresetId;
  markdown: string;
  updatedAt: string;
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

  return { preset, markdown, forwardCompat };
}

export function exportRpage(preset: PresetId, markdown: string): void {
  const payload: RpageV1 = {
    schemaVersion: 1,
    app: 'repaginate',
    preset,
    markdown,
    updatedAt: new Date().toISOString(),
  };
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
