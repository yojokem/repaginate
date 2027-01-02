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
} as const;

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
    return { ok: false, code: result.errorCode, message: result.safeMessage };
  }
  if (result.markdown.trim().length === 0) {
    return { ok: false, code: 'SYNTAX_PARSE_ERROR', message: OFFICE_IMPORT_MESSAGES.EMPTY };
  }
  return { ok: true, markdown: result.markdown, message: OFFICE_IMPORT_MESSAGES.DONE(filename) };
}
