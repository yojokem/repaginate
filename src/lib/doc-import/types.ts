import { ERROR_CATALOG, type ErrorCode } from '../errors';
import { toByteBucket, type ByteBucket } from '../analytics';

/**
 * 187-클로드B §2 S-1~S-13 · 231-피클 AC-1:
 * 브라우저 로컬 HWPX/PPTX 파서 PoC 1단계 보안 상한 상수 정본.
 */
export const DOC_IMPORT_LIMITS = Object.freeze({
  /** S-2: 입력 압축 파일 최대 크기 (30 MB) */
  maxArchiveBytes: 30 * 1024 * 1024,
  /** S-2: 중앙 디렉터리 최대 엔트리 수 (2,000개) */
  maxEntryCount: 2_000,
  /** S-2: 단일 엔트리 비압축 최대 크기 (20 MB) */
  maxEntryUncompressedBytes: 20 * 1024 * 1024,
  /** S-2: 전체 해제 누적 최대 크기 (100 MB) */
  maxTotalUncompressedBytes: 100 * 1024 * 1024,
  /** S-2: 엔트리별 최대 허용 압축비 (100:1) */
  maxCompressionRatio: 100,
  /** S-6: 단일 XML 파트 최대 크기 (10 MB) */
  maxXmlPartBytes: 10 * 1024 * 1024,
  /** S-6: XML 요소 최대 중첩 깊이 (256) */
  maxXmlDepth: 256,
  /** S-6: 단일 XML 파트 최대 요소 노드 수 (50,000) */
  maxXmlNodes: 50_000,
  /** S-6: Web Worker 파싱 워치독 타임아웃 (10,000 ms) */
  workerTimeoutMs: 10_000,
  /** S-9: Cloudflare Pages 단일 정적 자산/WASM 한도 (25 MiB) */
  maxWasmAssetBytes: 25 * 1024 * 1024,
  /** 298 #6: OLE2/CFB 디렉터리 최대 엔트리 수 (512개) */
  maxCfbStreams: 512,
  /** 298 #6: CFB 단일 스트림 최대 크기 (20 MB) */
  maxCfbStreamBytes: 20 * 1024 * 1024,
});

export type DocImportLimits = {
  maxArchiveBytes: number;
  maxEntryCount: number;
  maxEntryUncompressedBytes: number;
  maxTotalUncompressedBytes: number;
  maxCompressionRatio: number;
  maxXmlPartBytes: number;
  maxXmlDepth: number;
  maxXmlNodes: number;
  workerTimeoutMs: number;
  maxWasmAssetBytes: number;
  maxCfbStreams: number;
  maxCfbStreamBytes: number;
};

export type SupportedDocFormat = 'hwpx' | 'pptx' | 'hwp' | 'docx'; // 0154

export type SecurityGateId =
  | 'S-1'
  | 'S-2'
  | 'S-3'
  | 'S-4'
  | 'S-5'
  | 'S-6'
  | 'S-7'
  | 'S-8'
  | 'S-9'
  | 'S-10'
  | 'S-11'
  | 'S-12'
  | 'S-13';

/**
 * S-8: pptx-browser 등 외부 엔진 연동 시 Google Fonts / 외부 리소스 자동 호출을 강제 차단하는 불변 기본값.
 */
export const PPTX_SAFE_DEFAULTS = Object.freeze({
  allowExternalFonts: false as const,
  loadGoogleFonts: false as const,
  allowExternalFetch: false as const,
});

export interface ExternalRelationshipNote {
  id: string;
  type: string;
  /** S-8: 자동 네트워크 요청 없이 평문 참조로만 보존한 외부 타깃 문자열 */
  safeTargetText: string;
}

/**
 * #458 ssabro/hwpxjs (MIT, .hwpx + .hwp 5.0) 호환 플러그형 어댑터 인터페이스.
 * ZIP/XML 보안 게이트(S-2~S-6)를 통과한 검증된 파트 또는 HWP 5.0 OLE2 바이트만 전달받는다.
 */
export interface HwpxEngineAdapter {
  readonly name: string;
  readonly license: 'MIT' | 'Apache-2.0';
  parseHwpxParts?: (parts: ReadonlyMap<string, string>) => Promise<string> | string;
  parseHwp5Binary?: (bytes: Uint8Array) => Promise<string> | string;
}

/**
 * #458 pptx-browser (Zero-Dep MIT) 호환 플러그형 어댑터 인터페이스.
 * S-8에 따라 외부 폰트 로더 옵션은 항상 false로 잠긴 상태로만 전달된다.
 */
export interface PptxEngineAdapter {
  readonly name: string;
  readonly license: 'MIT' | 'Apache-2.0';
  parsePptxParts: (
    parts: ReadonlyMap<string, string>,
    safeConfig: typeof PPTX_SAFE_DEFAULTS,
  ) => Promise<string> | string;
}

export interface DocImportOptions {
  limits?: Partial<DocImportLimits>;
  /** S-8: true 전달 시 보안 위반으로 즉시 거부 */
  allowExternalFonts?: boolean;
  /** S-8: true 전달 시 보안 위반으로 즉시 거부 */
  loadGoogleFonts?: boolean;
  /** S-8: true 전달 시 보안 위반으로 즉시 거부 */
  allowExternalFetch?: boolean;
  /** Typst 출력 최대 바이트 검증 건너뛰기 여부 (기본 false = markdownToTypst escapeTypst 강제 통과) */
  truncateToTypstLimit?: boolean;
  hwpxAdapter?: HwpxEngineAdapter;
  pptxAdapter?: PptxEngineAdapter;
}

/** S-1: /e 익명 계측에 허용되는 메타데이터 (파일명·제목·본문 원문 절대 제외) */
export interface DocImportSafeMetrics {
  ext: SupportedDocFormat;
  byteBucket: ByteBucket;
}

export interface DocImportSuccess {
  ok: true;
  format: SupportedDocFormat;
  markdown: string;
  typst: string;
  sectionCount: number;
  externalRelCount: number;
  metrics: DocImportSafeMetrics;
  /** 0141: 64 KiB 한도로 뒷부분을 잘랐으면 true(잘리지 않았으면 키 없음) */
  truncated?: boolean;
}

/** S-11: 에러 6종 정본 매핑 결과 (스택·내부 경로·원문 노출 0) */
export interface DocImportFailure {
  ok: false;
  errorCode: ErrorCode;
  safeMessage: string;
}

export type DocImportResult = DocImportSuccess | DocImportFailure;

export class DocImportSecurityError extends Error {
  readonly errorCode: ErrorCode;
  readonly gate: SecurityGateId;

  constructor(errorCode: ErrorCode, gate: SecurityGateId, cause?: unknown) {
    super(errorCode);
    this.name = 'DocImportSecurityError';
    this.errorCode = errorCode;
    this.gate = gate;
    // 351-클로드B LOW-351-2: 디버깅용 원 오류 보존(사용자 노출 메시지·errorCode는 그대로, 열거 안 함)
    if (cause !== undefined) Object.defineProperty(this, 'cause', { value: cause, enumerable: false, configurable: true });
  }
}

export function resolveLimits(overrides?: Partial<DocImportLimits>): DocImportLimits {
  return {
    ...DOC_IMPORT_LIMITS,
    ...overrides,
  };
}

/** S-1: 파일명·원문 없이 확장자 버킷과 바이트 크기 버킷만 생성한다. */
export function buildDocImportMetricMeta(
  format: SupportedDocFormat,
  byteLength: number,
): DocImportSafeMetrics {
  return {
    ext: format,
    byteBucket: toByteBucket(byteLength),
  };
}

/** S-11: 모든 예외를 ERROR_CATALOG 6종 정본 중 하나로 치환하고 스택·경로를 제거한다. */
export function toSafeDocImportFailure(err: unknown): DocImportFailure {
  let code: ErrorCode = 'SYNTAX_PARSE_ERROR';
  if (err instanceof DocImportSecurityError && err.errorCode in ERROR_CATALOG) {
    code = err.errorCode;
  } else if (err instanceof Error && err.message in ERROR_CATALOG) {
    code = err.message as ErrorCode;
  }
  return {
    ok: false,
    errorCode: code,
    safeMessage: ERROR_CATALOG[code].ko.title,
  };
}
