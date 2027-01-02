// 0139: .hwpx·.pptx 가져오기 실배선 (doc-import 정본 모듈 재사용). 무료 100% · 게이트 없음 · .rpage schema 0.
// 파싱은 Web Worker 격리(S-6, 10초 상한) + 네트워크 0(S-1). 실패는 ERROR_CATALOG 6종으로만 알린다(S-11).
// 0140: .hwp(5.0 바이너리)도 받는다(hwp5-adapter: cfb-guard + hwp5-bodytext). 암호화·배포용 문서는 기존 S-10 거부.
import type { ErrorCode } from '../lib/errors';
import type { DocImportResult } from '../lib/doc-import/types';

export const OFFICE_IMPORT_EXTS = ['.hwpx', '.pptx', '.hwp', '.docx'] as const; // 0154 .docx

// 0158 MED-1114-1: 매크로·구형 바이너리 오피스는 일반 텍스트 경로로 흘려보내지 않고 즉시 거부한다(기존 원고 보존).
export const OFFICE_REJECT_EXTS = ['.docm', '.dotm', '.pptm', '.ppsm', '.potm', '.xlsm', '.doc', '.ppt', '.xls'] as const;

export const OFFICE_IMPORT_MESSAGES = {
  READING: '문서를 읽는 중입니다.',
  DONE: (name: string): string => `${name}의 글을 불러왔습니다. 서식은 본문 글만 옮깁니다.`,
  EMPTY: '문서에서 옮길 글을 찾지 못했습니다.',
  // 0148 OBS-1066-1: 가져오기 단계의 크기·압축비 거부는 조판 64 KB 한도와 원인이 다르다. 절단 버튼 없이 안내만 한다.
  REJECTED: '매크로가 든 문서나 예전 오피스 형식은 열지 않아요. .docx·.pptx로 저장한 뒤 다시 불러와 주세요. 지금 원고는 그대로 둡니다.', // 0158
  TOO_LARGE: '문서가 너무 크거나 압축 구조가 비정상이라 안전을 위해 열지 않았어요. 파일을 나눠 저장한 뒤 다시 불러와 주세요.',
  // 0161 OBS-1114-2: 매크로·암호 거부가 '브라우저'·'특수 기호' 안내로 보이던 것을 사유대로 알린다.
  MACRO: '매크로가 든 문서라 안전을 위해 열지 않았어요. 매크로 없는 .docx·.pptx로 저장한 뒤 다시 불러와 주세요. 지금 원고는 그대로 둡니다.',
  LOCKED: '암호가 걸린 문서라 열 수 없어요. 암호를 푼 뒤 다시 저장해 불러와 주세요. 지금 원고는 그대로 둡니다.',
} as const;

const OLE2_HEAD = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]; // 0161: 암호화 Office 패키지는 ZIP이 아닌 OLE2로 싸인다

async function isOle2Wrapped(file: Blob, filename: string): Promise<boolean> {
  if (filename.trim().toLowerCase().endsWith('.hwp')) return false; // .hwp는 원래 OLE2
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  return head.length === 8 && OLE2_HEAD.every((b, i) => head[i] === b);
}

export function isOfficeImportName(name: string): boolean {
  const n = name.trim().toLowerCase();
  return OFFICE_IMPORT_EXTS.some((ext) => n.endsWith(ext));
}

export function isRejectedOfficeName(name: string): boolean {
  const n = name.trim().toLowerCase();
  return OFFICE_REJECT_EXTS.some((ext) => n.endsWith(ext)); // 0158
}

export type OfficeImportOutcome =
  | { ok: true; markdown: string; message: string }
  | { ok: false; code: ErrorCode; message: string; noticeOnly?: boolean };

export type OfficeParser = (file: Blob, filename: string) => Promise<DocImportResult>;

export async function importOfficeFile(file: Blob, filename: string, parse: OfficeParser): Promise<OfficeImportOutcome> {
  const result = await parse(file, filename);
  if (!result.ok) {
    if (result.errorCode === 'INPUT_TOO_LARGE') {
      return { ok: false, code: 'INPUT_TOO_LARGE', message: OFFICE_IMPORT_MESSAGES.TOO_LARGE, noticeOnly: true };
    }
    // 0161 OBS-1114-2: 브라우저가 정상인데 온 UNSUPPORTED_BROWSER는 매크로 거부(S-10)다. 잘못된 '지원 환경 확인' 버튼 없이 안내만.
    if (result.errorCode === 'UNSUPPORTED_BROWSER' && typeof DecompressionStream === 'function') {
      return { ok: false, code: 'UNSUPPORTED_BROWSER', message: OFFICE_IMPORT_MESSAGES.MACRO, noticeOnly: true };
    }
    if (result.errorCode === 'SYNTAX_PARSE_ERROR' && (await isOle2Wrapped(file, filename))) {
      return { ok: false, code: 'SYNTAX_PARSE_ERROR', message: OFFICE_IMPORT_MESSAGES.LOCKED, noticeOnly: true };
    }
    return { ok: false, code: result.errorCode, message: result.safeMessage };
  }
  if (result.markdown.trim().length === 0) {
    return { ok: false, code: 'SYNTAX_PARSE_ERROR', message: OFFICE_IMPORT_MESSAGES.EMPTY };
  }
  return { ok: true, markdown: result.markdown, message: OFFICE_IMPORT_MESSAGES.DONE(filename) };
}
