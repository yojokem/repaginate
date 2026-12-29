import { describe, it, expect } from 'vitest';
import { formatWait, parseRetryAfter, map429, mapSyncResponse } from '../../src/lib/sync-errors';

describe('LOW-468-4 429 3종 매핑 (498-Muse 1안)', () => {
  it('Retry-After 경계 7건 + 헤더 없음 1건', () => {
    const cases: Array<[string | null, string, string]> = [
      ['0', '잠시', 'a moment'],
      ['30', '잠시', 'a moment'],
      ['59', '잠시', 'a moment'],
      ['60', '1분', '1 min'],
      ['3599', '60분', '60 min'],
      ['3600', '1시간', '1 h'],
      ['7200', '2시간', '2 h'],
      [null, '잠시', 'a moment'],
    ];
    for (const [h, ko, en] of cases) {
      expect(formatWait(parseRetryAfter(h), 'ko')).toBe(ko);
      expect(formatWait(parseRetryAfter(h), 'en')).toBe(en);
    }
  });

  it('파싱 실패(HTTP-date·음수·소수·공백)는 "잠시" 폴백', () => {
    for (const h of ['Wed, 21 Oct 2026 07:28:00 GMT', '-5', '1.5', '', 'abc']) expect(parseRetryAfter(h)).toBeNull();
    expect(map429('rate_limited', 'abc', 'ko').title).toBe('요청이 잠시 몰렸어요. 잠시 뒤에 다시 시도해 주세요.');
  });

  it('3종이 서로 다른 문구로 분리되고 자리표시자가 남지 않는다', () => {
    const t = (['rate_limited', 'doc_quota', 'global_quota'] as const).map((c) => map429(c, '3600', 'ko'));
    expect(new Set(t.map((x) => x.title)).size).toBe(3);
    for (const lang of ['ko', 'en'] as const) for (const c of ['rate_limited', 'doc_quota', 'global_quota'])
      expect(JSON.stringify(map429(c, '120', lang))).not.toContain('{wait}');
  });

  it('global_quota Retry-After 3600 → "1시간 뒤", 원문 보존 + .rpage 동선', () => {
    const g = map429('global_quota', '3600', 'ko');
    expect(g.title).toBe('지금은 동기화가 잠시 쉬고 있어요. 1시간 뒤에 다시 시도해 주세요.');
    expect(g.action).toContain('.rpage');
    expect(map429('global_quota', '3600', 'en').title).toBe('Sync is taking a short break. Try again in 1 h.');
  });

  it('doc_quota는 대기 안내 없음, 삭제·내보내기 동선만', () => {
    const d = map429('doc_quota', '3600', 'ko');
    expect(d.title).not.toMatch(/뒤에|시간|분/);
    expect(d.recovery).toBe('DELETE_OR_EXPORT_RPAGE');
  });

  it('미분류 429는 rate_limited 폴백, 내부어(global·quota) 노출 0', () => {
    const u = map429('weird', null, 'en');
    expect(u.code).toBe('rate_limited');
    for (const lang of ['ko', 'en'] as const) for (const c of ['rate_limited', 'doc_quota', 'global_quota']) {
      const s = JSON.stringify({ t: map429(c, '60', lang).title, a: map429(c, '60', lang).action });
      expect(s).not.toMatch(/global|quota|HWP|E2EE|변환|convert/i);
    }
  });

  it('mapSyncResponse: 429 아님 → null, 본문 파싱 실패 → rate_limited', async () => {
    const mk = (status: number, body: unknown, ra?: string) =>
      new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: ra ? { 'Retry-After': ra } : {} });
    expect(await mapSyncResponse(mk(200, { ok: true }), 'ko')).toBeNull();
    expect((await mapSyncResponse(mk(429, { error: 'global_quota' }, '3600'), 'ko'))?.code).toBe('global_quota');
    expect((await mapSyncResponse(mk(429, 'not json'), 'ko'))?.code).toBe('rate_limited');
  });
});
