import { describe, expect, it } from 'vitest';
import { RATE, createSyncHandler, type SyncStore, type BlobStore } from '../../src/server/sync/http';

// LOW-654-1 (654-클로드B · 1245 §2): CF-Connecting-IP가 없으면 IP 상한을 건너뛰지 않고 한 통으로 묶는다.
const ORIGIN = 'https://repaginate.app';

function deps() {
  const rate = new Map<string, number>();
  const keys: string[] = [];
  const sent: string[] = [];
  const store = {
    async rateHit(k: string, w: number) { keys.push(k); const c = (rate.get(`${k}|${w}`) ?? 0) + 1; rate.set(`${k}|${w}`, c); return c; },
    async putMagicToken() {},
    async takeMagicToken() { return null; },
    async getSession() { return null; },
  } as unknown as SyncStore;
  const blobs = { async put() {}, async get() { return null; }, async delete() {} } as BlobStore;
  const h = createSyncHandler({ store, blobs, mailer: { async sendMagicLink(_e, tok) { sent.push(tok); } }, secret: 'x'.repeat(32), origin: ORIGIN, now: () => 1_000_000 });
  const req = (email: string, ip?: string) =>
    h(new Request(`${ORIGIN}/api/auth/request`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...(ip === undefined ? {} : { 'CF-Connecting-IP': ip }) }, body: JSON.stringify({ email }) }));
  return { req, sent, keys };
}

describe('LOW-654-1 IP 헤더 없음', () => {
  it('헤더 없는 요청은 서로 다른 이메일이어도 한 통으로 IP 상한을 받는다', async () => {
    const d = deps();
    for (let i = 0; i < RATE.authIp.limit; i++) expect((await d.req(`n${i}@b.co`)).status).toBe(202);
    expect((await d.req('over@b.co')).status).toBe(429);
    expect(d.sent).toHaveLength(RATE.authIp.limit);
  });
  it('빈 헤더·공백 헤더도 같은 통', async () => {
    const d = deps();
    for (let i = 0; i < RATE.authIp.limit; i++) await d.req(`e${i}@b.co`, i % 2 ? '' : '  ');
    expect((await d.req('over@b.co')).status).toBe(429);
  });
  it('헤더가 있으면 기존대로 IP별로 따로 센다', async () => {
    const d = deps();
    for (let i = 0; i < RATE.authIp.limit; i++) await d.req(`a${i}@b.co`);
    expect((await d.req('b@b.co', '198.51.100.9')).status).toBe(202);
  });
  it('저장소에 가는 키는 해시뿐(원문 IP·none 글자 0)', async () => {
    const d = deps();
    await d.req('k@b.co', '198.51.100.9');
    await d.req('k2@b.co');
    expect(d.keys.some((k) => k.includes('198.51') || k.includes('none') || k.includes('@'))).toBe(false);
  });
});
