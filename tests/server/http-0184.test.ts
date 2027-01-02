import { describe, expect, it } from 'vitest';
import { RATE, createSyncHandler, type SyncStore, type BlobStore } from '../../src/server/sync/http';

// 0184 (1222-클로드B §3 ①④ · 1235 §4): 동기화 서버 연결 전 필수 2건.
// ① auth.request 전역 일일 상한 ④ 모든 API 응답 X-Content-Type-Options: nosniff
const ORIGIN = 'https://repaginate.app';

function deps() {
  const rate = new Map<string, number>();
  const sent: string[] = [];
  const store = {
    async rateHit(k: string, w: number) { const c = (rate.get(`${k}|${w}`) ?? 0) + 1; rate.set(`${k}|${w}`, c); return c; },
    async putMagicToken() {},
    async takeMagicToken() { return null; },
    async getSession() { return null; },
  } as unknown as SyncStore;
  const blobs = { async put() {}, async get() { return null; }, async delete() {} } as BlobStore;
  let t = 1_000_000;
  const h = createSyncHandler({ store, blobs, mailer: { async sendMagicLink(_e, tok) { sent.push(tok); } }, secret: 'x'.repeat(32), origin: ORIGIN, now: () => t });
  const req = (email: string, ip: string) =>
    h(new Request(`${ORIGIN}/api/auth/request`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'CF-Connecting-IP': ip }, body: JSON.stringify({ email }) }));
  return { h, req, sent, tick: (ms: number) => { t += ms; } };
}

describe('0184 sync 연결 전 보강', () => {
  it('1. 전역 상한은 하루 100통', () => {
    expect(RATE.authGlobal).toEqual({ windowMs: 86_400_000, limit: 100 });
  });

  it('2. 서로 다른 IP·이메일로 나눠 보내도 하루 100통을 넘으면 429 · 발송 0', async () => {
    const d = deps();
    for (let i = 0; i < RATE.authGlobal.limit; i++) expect((await d.req(`u${i}@b.co`, `10.0.${i >> 8}.${i & 255}`)).status).toBe(202);
    expect(d.sent).toHaveLength(RATE.authGlobal.limit);
    const over = await d.req('late@b.co', '10.9.9.9');
    expect(over.status).toBe(429);
    expect(await over.json()).toEqual({ error: 'rate_limited' });
    expect(d.sent).toHaveLength(RATE.authGlobal.limit);
    d.tick(RATE.authGlobal.windowMs); // 다음 날 창
    expect((await d.req('next@b.co', '10.9.9.9')).status).toBe(202);
  });

  it('3. IP에서 막힌 시도는 전역 몫을 쓰지 않는다', async () => {
    const d = deps();
    for (let i = 0; i < RATE.authIp.limit + 20; i++) await d.req(`x${i}@b.co`, '10.1.1.1');
    // 같은 IP 20건은 IP 상한에서 막힘 → 전역 사용량은 authIp.limit(5)건뿐
    for (let i = 0; i < RATE.authGlobal.limit - RATE.authIp.limit; i++) expect((await d.req(`y${i}@b.co`, `10.2.${i >> 8}.${i & 255}`)).status).toBe(202);
    expect((await d.req('z@b.co', '10.3.3.3')).status).toBe(429);
  });

  it('4. 성공·오류·빈 응답 모두 nosniff', async () => {
    const d = deps();
    const ok = await d.req('a@b.co', '10.0.0.1');
    const notFound = await d.h(new Request(`${ORIGIN}/api/nope`, { headers: { Origin: ORIGIN } }));
    const forbidden = await d.h(new Request(`${ORIGIN}/api/auth/request`, { method: 'POST', headers: { Origin: 'https://evil.example' } }));
    const noSession = await d.h(new Request(`${ORIGIN}/api/docs`, { headers: { Origin: ORIGIN } }));
    for (const r of [ok, notFound, forbidden, noSession]) expect(r.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect([ok.status, notFound.status, forbidden.status, noSession.status]).toEqual([202, 404, 403, 401]);
  });
});
