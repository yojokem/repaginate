import { DocImportSecurityError, resolveLimits, type DocImportLimits } from './types';
import type { CfbFile } from './cfb-guard';

/**
 * 314 #6 후속: 구형 HWP 5.x 본문 텍스트 추출 (자체 구현, 새 의존성 0).
 * - 입력은 cfb-guard를 통과한 CfbFile만 받는다. 압축 해제는 호출부가 주입(inflate)한다.
 * - FileHeader 서명·버전 확인, 암호(bit1)·배포용(bit2) 문서는 거부.
 * - 레코드 헤더(tag 10bit·level 10bit·size 12bit, 0xFFF면 다음 u32) 경계 검사, 레코드 수 상한.
 * - HWPTAG_PARA_TEXT(67)만 읽어 문단 텍스트로. 제어문자는 HWP 5.0 명세의 문자/인라인/확장 구분대로 건너뜀.
 * - 출력 Markdown은 줄 첫머리 마크다운·HTML 주석 기호를 이스케이프(본문이 쪽 나눔 마커·제목으로 오인되지 않게).
 * UI 미연결. HWP는 골든+클로드B PASS 전 미출시(U-1).
 */

const SIGNATURE = 'HWP Document File';
const TAG_PARA_TEXT = 0x10 + 51;
const MAX_SECTIONS = 256;
const MAX_RECORDS_PER_SECTION = 200_000;

export interface Hwp5Header {
  version: string;
  compressed: boolean;
}

/**
 * 주입 압축 해제 계약(MED-348-2): 출력이 maxBytes를 넘으면 반드시 throw하고, maxBytes를 넘는 바이트를 할당하지 않는다.
 * 던진 오류는 extractHwp5Text가 S-2(DocImportSecurityError)로 정규화한다. 반환값은 호출부가 다시 상한 검사한다.
 */
export type Inflate = (compressed: Uint8Array, maxBytes: number) => Promise<Uint8Array>;

function fail(gate: 'S-2' | 'S-10' = 'S-10', cause?: unknown): never {
  throw new DocImportSecurityError(gate === 'S-2' ? 'INPUT_TOO_LARGE' : 'SYNTAX_PARSE_ERROR', gate, cause);
}

export function parseHwp5Header(bytes: Uint8Array | null): Hwp5Header {
  if (!bytes || bytes.byteLength < 40) fail();
  for (let i = 0; i < SIGNATURE.length; i++) if (bytes[i] !== SIGNATURE.charCodeAt(i)) fail();
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ver = v.getUint32(32, true);
  const major = ver >>> 24;
  if (major !== 5) fail();
  const props = v.getUint32(36, true);
  if (props & 0b110) fail(); // 암호·배포용
  return {
    version: `${major}.${(ver >>> 16) & 0xff}.${(ver >>> 8) & 0xff}.${ver & 0xff}`,
    compressed: (props & 1) === 1,
  };
}

export interface Hwp5Record {
  tag: number;
  level: number;
  payload: Uint8Array;
}

export function readRecords(section: Uint8Array): Hwp5Record[] {
  const v = new DataView(section.buffer, section.byteOffset, section.byteLength);
  const out: Hwp5Record[] = [];
  let p = 0;
  while (p < section.byteLength) {
    if (p + 4 > section.byteLength) fail();
    const h = v.getUint32(p, true);
    p += 4;
    let size = h >>> 20;
    if (size === 0xfff) {
      if (p + 4 > section.byteLength) fail();
      size = v.getUint32(p, true);
      p += 4;
    }
    if (size > section.byteLength - p) fail();
    out.push({ tag: h & 0x3ff, level: (h >>> 10) & 0x3ff, payload: section.subarray(p, p + size) });
    p += size;
    if (out.length > MAX_RECORDS_PER_SECTION) fail('S-2');
  }
  return out;
}

const INLINE = new Set([4, 5, 6, 7, 8, 9, 19, 20]);
const EXTENDED = new Set([1, 2, 3, 11, 12, 14, 15, 16, 17, 18, 21, 22, 23]);

/** PARA_TEXT payload(UTF-16LE) → 평문. 인라인·확장 제어는 8 WCHAR 점유. */
export function decodeParaText(payload: Uint8Array): string {
  const n = payload.byteLength >>> 1;
  const v = new DataView(payload.buffer, payload.byteOffset, n * 2);
  let s = '';
  for (let i = 0; i < n; ) {
    const c = v.getUint16(i * 2, true);
    if (c >= 32) {
      s += String.fromCharCode(c);
      i++;
      continue;
    }
    if (INLINE.has(c) || EXTENDED.has(c)) {
      if (c === 9) s += '\t';
      i += 8;
      continue;
    }
    if (c === 10) s += '\n';
    else if (c === 24) s += '-';
    else if (c === 30 || c === 31) s += ' ';
    i++;
    if (c === 13) break;
  }
  // 짝 없는 서로게이트·양방향 제어 제거 (LOW-342-4 동일 취지)
  return s
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
    .replace(/[\u202A-\u202E\u2066-\u2069]/g, '');
}

/**
 * 줄 첫머리를 마크다운 문법·HTML 주석·쪽 나눔 별칭으로 읽히지 않게 CommonMark 이스케이프.
 * 줄 앞 공백은 제거한다(4칸 들여쓰기 코드블록 방지, LOW-348-5). 번호 목록은 `1\.`처럼 구두점을 이스케이프한다.
 * transpile.ts가 줄 첫머리 `\`+ASCII 기호·`숫자\.`를 소비하므로 PDF에는 원문 그대로 보인다(MED-348-1).
 */
export function escapeLine(line: string): string {
  const t = line.replace(/\s+$/u, '');
  const m = /^(\s*)/.exec(t)!;
  // LOW-351-1 짝: 변환기가 줄 중간 `\\`+기호도 소비하므로 HWP 원문 백슬래시는 전부 두 배로 만들어 개수를 보존한다.
  const rest = t
    .slice(m[1].length)
    .replace(/\\/g, '\\\\')
    // 371-클로드B §3: HWP 본문은 평문이므로 변환기가 인라인으로 해석하는 기호(강조 `*`·코드 `\``·링크 `[` `]`)를
    // 줄 중간에서도 이스케이프해 원문 그대로 보이게 한다(충실도 우선). 백슬래시 2배화 다음에 두어야 개수가 맞는다.
    .replace(/[*`\[\]]/g, '\\$&');
  const num = /^(\d+)([.)])(\s.*)$/.exec(rest);
  if (num) return `${num[1]}\\${num[2]}${num[3]}`;
  if (/^(#|>|[-*+](\s|$)|`{3}|~{3}|<|\||={3}|-{3}|_{3}|\*{3}|=|\+)/.test(rest)) return '\\' + rest;
  return rest;
}

export function paragraphsToMarkdown(paras: readonly string[]): string {
  return paras
    .map((p) => p.split('\n').map(escapeLine).filter((l) => l.length > 0).join('  \n'))
    .filter((p) => p.length > 0)
    .join('\n\n');
}

export interface Hwp5Text {
  header: Hwp5Header;
  sectionCount: number;
  paragraphs: string[];
  markdown: string;
}

export async function extractHwp5Text(
  cfb: CfbFile,
  inflate: Inflate,
  limitOverrides?: Partial<DocImportLimits>,
): Promise<Hwp5Text> {
  const limits = resolveLimits(limitOverrides);
  const header = parseHwp5Header(cfb.readStream('FileHeader'));
  const paragraphs: string[] = [];
  let total = 0;
  let sectionCount = 0;
  for (let i = 0; i < MAX_SECTIONS; i++) {
    const raw = cfb.readStream(`BodyText/Section${i}`);
    if (!raw) break;
    let sec = raw;
    if (header.compressed) {
      try {
        sec = await inflate(raw, limits.maxEntryUncompressedBytes);
      } catch (e) {
        if (e instanceof DocImportSecurityError) throw e;
        fail('S-2', e); // MED-348-2·LOW-351-2(cause 보존): 주입 함수 오류(상한 초과·손상 스트림)를 보안 오류로 정규화
      }
    }
    if (sec.byteLength > limits.maxEntryUncompressedBytes) fail('S-2');
    total += sec.byteLength;
    if (total > limits.maxTotalUncompressedBytes) fail('S-2');
    for (const r of readRecords(sec)) if (r.tag === TAG_PARA_TEXT) paragraphs.push(decodeParaText(r.payload));
    sectionCount++;
  }
  if (sectionCount === 0) fail();
  return { header, sectionCount, paragraphs, markdown: paragraphsToMarkdown(paragraphs) };
}
