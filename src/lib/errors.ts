export type ErrorCode =
  | 'UNSUPPORTED_BROWSER'
  | 'INPUT_TOO_LARGE'
  | 'COMPILE_TIMEOUT'
  | 'SYNTAX_PARSE_ERROR'
  | 'ASSET_LOAD_FAILED'
  | 'STORAGE_QUOTA_EXCEEDED';

export interface ErrorSpec {
  ko: { title: string; action: string };
  en: { title: string; action: string };
  recovery: 'NONE' | 'TRUNCATE_64K' | 'RESTART_WORKER' | 'PLAIN_FALLBACK' | 'RELOAD_ASSETS' | 'EXPORT_RPAGE';
}

export const ERROR_CATALOG: Record<ErrorCode, ErrorSpec> = {
  UNSUPPORTED_BROWSER: {
    ko: { title: '최신 Chrome·Safari·Edge 브라우저에서 이용해 주세요.', action: '지원 환경 확인' },
    en: { title: 'Please open Repaginate in a recent Chrome, Safari, or Edge browser.', action: 'Check requirements' },
    recovery: 'NONE',
  },
  INPUT_TOO_LARGE: {
    ko: { title: '한 번에 64 KB(65,536 B)까지만 조판할 수 있어요.', action: '앞 64 KB만 적용' },
    en: { title: 'Maximum input size is 64 KB (65,536 B).', action: 'Trim to 64 KB' },
    recovery: 'TRUNCATE_64K',
  },
  COMPILE_TIMEOUT: {
    ko: { title: '조판이 8초를 넘겨 자동 중단되었어요. 표·코드를 줄여 다시 시도해 주세요.', action: '엔진 재시작' },
    en: { title: 'Compilation exceeded 8s and was reset. Try simplifying large tables or code.', action: 'Restart engine' },
    recovery: 'RESTART_WORKER',
  },
  SYNTAX_PARSE_ERROR: {
    ko: { title: '일부 특수 기호 정리 중 오류가 발생했어요.', action: '일반 텍스트로 다시 조판' },
    en: { title: 'Some special characters could not be parsed.', action: 'Retry as plain text' },
    recovery: 'PLAIN_FALLBACK',
  },
  ASSET_LOAD_FAILED: {
    ko: { title: '조판 엔진 또는 폰트를 불러오지 못했어요. 네트워크를 확인해 주세요.', action: '다시 불러오기' },
    en: { title: 'Failed to load the typesetting engine or fonts. Check your connection.', action: 'Retry load' },
    recovery: 'RELOAD_ASSETS',
  },
  STORAGE_QUOTA_EXCEEDED: {
    ko: { title: '브라우저 임시 저장 공간이 부족해요. .rpage 파일로 보관해 주세요.', action: '.rpage 저장' },
    en: { title: 'Browser storage is full. Download a .rpage backup to keep your work.', action: 'Save .rpage' },
    recovery: 'EXPORT_RPAGE',
  },
};
