import { describe, it, expect } from 'vitest';
import { ERROR_CATALOG, type ErrorCode } from '../../src/lib/errors';

describe('ERROR_CATALOG (#267 에러 6종)', () => {
  const codes: ErrorCode[] = [
    'UNSUPPORTED_BROWSER',
    'INPUT_TOO_LARGE',
    'COMPILE_TIMEOUT',
    'SYNTAX_PARSE_ERROR',
    'ASSET_LOAD_FAILED',
    'STORAGE_QUOTA_EXCEEDED',
  ];

  it('6종 코드가 모두 있고 한/영 문구·복구 액션이 있다', () => {
    expect(Object.keys(ERROR_CATALOG).sort()).toEqual([...codes].sort());
    for (const c of codes) {
      const spec = ERROR_CATALOG[c];
      expect(spec.ko.title.length).toBeGreaterThan(0);
      expect(spec.ko.action.length).toBeGreaterThan(0);
      expect(spec.en.title.length).toBeGreaterThan(0);
      expect(spec.en.action.length).toBeGreaterThan(0);
      expect(spec.recovery.length).toBeGreaterThan(0);
    }
  });

  it('복구 액션 매핑이 #267 표와 일치한다', () => {
    expect(ERROR_CATALOG.UNSUPPORTED_BROWSER.recovery).toBe('NONE');
    expect(ERROR_CATALOG.INPUT_TOO_LARGE.recovery).toBe('TRUNCATE_64K');
    expect(ERROR_CATALOG.COMPILE_TIMEOUT.recovery).toBe('RESTART_WORKER');
    expect(ERROR_CATALOG.SYNTAX_PARSE_ERROR.recovery).toBe('PLAIN_FALLBACK');
    expect(ERROR_CATALOG.ASSET_LOAD_FAILED.recovery).toBe('RELOAD_ASSETS');
    expect(ERROR_CATALOG.STORAGE_QUOTA_EXCEEDED.recovery).toBe('EXPORT_RPAGE');
  });
});
