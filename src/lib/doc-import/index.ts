import { markdownToTypst, MAX_INPUT_BYTES } from '../../core/transpile';
import {
  buildDocImportMetricMeta,
  DOC_IMPORT_LIMITS,
  DocImportSecurityError,
  PPTX_SAFE_DEFAULTS,
  resolveLimits,
  toSafeDocImportFailure,
  type DocImportOptions,
  type DocImportResult,
  type SupportedDocFormat,
} from './types';
import { inspectAndOpenZip } from './zip-guard';
import { parseHwpxArchive } from './hwpx-parser';
import { assertSafePptxOptions, parsePptxArchive } from './pptx-parser';
import { parseDocxArchive } from './docx-parser'; // 0154

export {
  DOC_IMPORT_LIMITS,
  DocImportSecurityError,
  PPTX_SAFE_DEFAULTS,
  buildDocImportMetricMeta,
  toSafeDocImportFailure,
  inspectAndOpenZip,
  assertSafePptxOptions,
};
export type {
  DocImportLimits,
  DocImportOptions,
  DocImportResult,
  DocImportSuccess,
  DocImportFailure,
  DocImportSafeMetrics,
  HwpxEngineAdapter,
  PptxEngineAdapter,
  SupportedDocFormat,
} from './types';

const OLE2_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1] as const;
const PK_LOCAL_MAGIC = [0x50, 0x4b, 0x03, 0x04] as const;
const ENCODER = new TextEncoder();

function startsWithMagic(bytes: Uint8Array, sig: readonly number[]): boolean {
  if (bytes.byteLength < sig.length) return false;
  for (let i = 0; i < sig.length; i++) {
    if (bytes[i] !== sig[i]) return false;
  }
  return true;
}

function detectExtension(filename: string): string {
  const clean = filename.trim().toLowerCase();
  const dot = clean.lastIndexOf('.');
  return dot === -1 ? '' : clean.slice(dot);
}

/** UTF-8 문자 경계를 보존하며 64 KiB 한도로 절단 (truncateToTypstLimit 옵션용) */
function truncateUtf8ForTypst(input: string, maxBytes = MAX_INPUT_BYTES): string {
  if (ENCODER.encode(input).byteLength <= maxBytes) return input;
  let bytes = 0;
  let out = '';
  for (const ch of input) {
    const len = ENCODER.encode(ch).byteLength;
    if (bytes + len > maxBytes) break;
    bytes += len;
    out += ch;
  }
  return out;
}

// 0145 (1055 §4-1 ②): Blob/File은 arrayBuffer()로 통째 읽기 전에 size로 먼저 거른다(0바이트·상한 초과는 메모리에 올리지 않음).
async function toUint8Array(input: Uint8Array | ArrayBuffer | Blob, maxBytes = Infinity): Promise<Uint8Array> {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (typeof Blob !== 'undefined' && input instanceof Blob) {
    if (input.size === 0) throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
    if (input.size > maxBytes) throw new DocImportSecurityError('INPUT_TOO_LARGE', 'S-2');
    return new Uint8Array(await input.arrayBuffer());
  }
  throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
}

/**
 * S-10: HWP 5.0 OLE2 바이너리 내 "HWP Document File" 헤더 시그니처와 속성 비트(암호화 bit 1 · 배포용 문서 bit 2)를 검사한다.
 */
function inspectHwp5OleHeader(bytes: Uint8Array): void {
  const asciiSig = 'HWP Document File';
  const sigBytes = ENCODER.encode(asciiSig);
  let foundOffset = -1;

  const scanLimit = Math.min(bytes.byteLength - 40, 256 * 1024);
  for (let i = 512; i <= scanLimit; i += 512) {
    let matched = true;
    for (let k = 0; k < sigBytes.byteLength; k++) {
      if (bytes[i + k] !== sigBytes[k]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      foundOffset = i;
      break;
    }
  }

  if (foundOffset === -1) {
    throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
  }

  // HWP 5.0 FileHeader 구조: offset + 32 = version(4B), offset + 36 = properties bitmask(4B LE)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const props = view.getUint32(foundOffset + 36, true);
  const isEncrypted = (props & 0x02) !== 0;
  const isDistribution = (props & 0x04) !== 0;
  const isDrm = (props & 0x10) !== 0;

  if (isEncrypted || isDistribution || isDrm) {
    throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
  }
}

/**
 * 187-클로드B S-1~S-13 · 231-피클 AC-1:
 * 브라우저 로컬 전용 .hwpx / .pptx (및 어댑터 연결 시 .hwp 5.0) 파서 진입점.
 * - S-1: 네트워크 전송 0 (File/ArrayBuffer 로컬 메모리 전용, 계측 메타에는 확장자·크기 버킷만)
 * - S-7: 추출 텍스트는 markdownToTypst(escapeTypst) 강제 경유
 * - S-11: 모든 실패는 ERROR_CATALOG 6종 정본 중 하나로 안전 매핑(스택·경로 노출 0)
 */
export async function parseLocalOfficeDocument(
  input: Uint8Array | ArrayBuffer | Blob,
  filename: string,
  options: DocImportOptions = {},
): Promise<DocImportResult> {
  try {
    const limits = resolveLimits(options.limits);
    assertSafePptxOptions(options);

    const bytes = await toUint8Array(input, limits.maxArchiveBytes);
    // S-10: 0바이트 거부
    if (bytes.byteLength === 0) {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
    }
    // S-2: 30 MB 초과 입력 거부
    if (bytes.byteLength > limits.maxArchiveBytes) {
      throw new DocImportSecurityError('INPUT_TOO_LARGE', 'S-2');
    }

    const ext = detectExtension(filename);

    // S-10: 매크로(.pptm/.ppsm/.docm) 및 구형 .ppt(1차 제외 · #458 · 187 §2) 즉시 거부
    if (ext === '.pptm' || ext === '.ppsm' || ext === '.docm' || ext === '.ppt') {
      throw new DocImportSecurityError('UNSUPPORTED_BROWSER', 'S-10');
    }

    let format: SupportedDocFormat;
    let markdown: string;
    let sectionCount = 0;
    let externalRelCount = 0;

    if (ext === '.hwpx') {
      // S-10: 확장자(.hwpx) + 매직 바이트(PK\x03\x04) 동시 일치 필수
      if (!startsWithMagic(bytes, PK_LOCAL_MAGIC)) {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
      }
      const zip = inspectAndOpenZip(bytes, limits);
      const parsed = await parseHwpxArchive(zip, options);
      format = 'hwpx';
      markdown = parsed.markdown;
      sectionCount = parsed.sectionCount;
      externalRelCount = parsed.externalRelCount;
    } else if (ext === '.pptx') {
      // S-10: 확장자(.pptx) + 매직 바이트(PK\x03\x04) 동시 일치 필수 (Office 암호화 OLE2 래퍼 D0CF11E0 자동 거부)
      if (!startsWithMagic(bytes, PK_LOCAL_MAGIC)) {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
      }
      const zip = inspectAndOpenZip(bytes, limits);
      const parsed = await parsePptxArchive(zip, options);
      format = 'pptx';
      markdown = parsed.markdown;
      sectionCount = parsed.sectionCount;
      externalRelCount = parsed.externalRelCount;
    } else if (ext === '.docx') {
      // 0154: 확장자(.docx) + 매직 바이트(PK\x03\x04) 동시 일치 필수 (암호화 OLE2 래퍼 D0CF11E0 자동 거부)
      if (!startsWithMagic(bytes, PK_LOCAL_MAGIC)) {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
      }
      const zip = inspectAndOpenZip(bytes, limits);
      const parsed = await parseDocxArchive(zip, options);
      format = 'docx';
      markdown = parsed.markdown;
      sectionCount = parsed.sectionCount;
      externalRelCount = parsed.externalRelCount;
    } else if (ext === '.hwp') {
      // S-10: HWP 5.0 = OLE2 D0CF11E0 매직 + FileHeader 암호화/배포용 플래그 검사
      if (!startsWithMagic(bytes, OLE2_MAGIC)) {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
      }
      inspectHwp5OleHeader(bytes);
      if (!options.hwpxAdapter?.parseHwp5Binary) {
        throw new DocImportSecurityError('UNSUPPORTED_BROWSER', 'S-9');
      }
      format = 'hwp';
      markdown = await options.hwpxAdapter.parseHwp5Binary(bytes);
      sectionCount = 1;
    } else {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
    }

    const finalMarkdown = options.truncateToTypstLimit
      ? truncateUtf8ForTypst(markdown)
      : markdown;

    // S-7: 모든 추출 본문은 markdownToTypst (내부 escapeTypstText + 64 KiB 검증) 경유 필수
    const typst = markdownToTypst(finalMarkdown);

    return {
      ok: true,
      format,
      markdown: finalMarkdown,
      typst,
      sectionCount,
      externalRelCount,
      metrics: buildDocImportMetricMeta(format, bytes.byteLength),
      ...(finalMarkdown.length !== markdown.length ? { truncated: true } : {}), // 0141
    };
  } catch (err) {
    return toSafeDocImportFailure(err);
  }
}

export interface WorkerLike {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  terminate(): void;
  onmessage: ((ev: { data: DocImportResult }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

/**
 * S-6: Web Worker 격리 실행 + 10초(기본값) 초과 시 즉시 worker.terminate() 후 COMPILE_TIMEOUT 반환.
 */
export async function parseLocalOfficeDocumentInWorker(
  input: Uint8Array | ArrayBuffer | Blob,
  filename: string,
  options: DocImportOptions & {
    createWorker?: () => WorkerLike;
  } = {},
): Promise<DocImportResult> {
  const limits = resolveLimits(options.limits);
  try {
    assertSafePptxOptions(options);
    const bytes = await toUint8Array(input, limits.maxArchiveBytes);
    if (bytes.byteLength === 0) {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
    }
    if (bytes.byteLength > limits.maxArchiveBytes) {
      throw new DocImportSecurityError('INPUT_TOO_LARGE', 'S-2');
    }

    const factory =
      options.createWorker ??
      (typeof Worker === 'function'
        ? () =>
            new Worker(new URL('./doc-import.worker.ts', import.meta.url), {
              type: 'module',
            }) as unknown as WorkerLike
        : null);

    if (!factory) {
      return await parseLocalOfficeDocument(bytes, filename, options);
    }

    const worker = factory();
    const copy = bytes.slice();

    return await new Promise<DocImportResult>((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        worker.terminate();
        resolve(toSafeDocImportFailure(new DocImportSecurityError('COMPILE_TIMEOUT', 'S-6')));
      }, limits.workerTimeoutMs);

      worker.onmessage = (ev) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        worker.terminate();
        resolve(ev.data);
      };

      worker.onerror = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        worker.terminate();
        resolve(toSafeDocImportFailure(new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-11')));
      };

      worker.postMessage(
        {
          buffer: copy.buffer,
          filename,
          limits: options.limits,
          truncateToTypstLimit: options.truncateToTypstLimit,
        },
        [copy.buffer],
      );
    });
  } catch (err) {
    return toSafeDocImportFailure(err);
  }
}
