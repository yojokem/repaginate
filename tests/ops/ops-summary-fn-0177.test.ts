import { describe, it, expect, vi } from 'vitest';
import { handleOpsSummary } from '../../functions/ops/summary';

const KEY = 'k'.repeat(32);
const ACCOUNT = 'a'.repeat(32);
const req = (auth?: string) =>
  new Request('https://repaginate.app/ops/summary', { headers: auth ? { Authorization: auth } : {} });

describe('0177 GET /ops/summary (운영자 키 잠금 · 읽기 전용 집계)', () => {
  it('1. OPS_KEY 미설정 또는 32자 미만이면 404(기본 잠김) · 조회 0', async () => {
    const f = vi.fn();
    expect((await handleOpsSummary({ request: req(`Bearer ${KEY}`), env: {} }, f)).status).toBe(404);
    expect((await handleOpsSummary({ request: req('Bearer short'), env: { OPS_KEY: 'short' } }, f)).status).toBe(404);
    const k31 = 'k'.repeat(31); // 0181: 경계값. 맞는 키라도 31자면 잠김
    expect((await handleOpsSummary({ request: req(`Bearer ${k31}`), env: { OPS_KEY: k31 } }, f)).status).toBe(404);
    expect(f).not.toHaveBeenCalled();
  });

  it('2. 키가 틀리거나 없으면 401 · 조회 0 · no-store', async () => {
    const f = vi.fn();
    const r1 = await handleOpsSummary({ request: req('Bearer wrong'), env: { OPS_KEY: KEY } }, f);
    const r2 = await handleOpsSummary({ request: req(), env: { OPS_KEY: KEY } }, f);
    expect(r1.status).toBe(401);
    expect(r2.status).toBe(401);
    expect(r1.headers.get('Cache-Control')).toBe('no-store');
    expect(r1.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(f).not.toHaveBeenCalled();
  });

  it('3. 키는 맞고 집계 비밀값이 없으면 configured:false · 조회 0', async () => {
    const f = vi.fn();
    const r = await handleOpsSummary({ request: req(`Bearer ${KEY}`), env: { OPS_KEY: KEY } }, f);
    expect(r.status).toBe(200);
    const body = (await r.json()) as { configured: boolean; days: unknown[] };
    expect(body.configured).toBe(false);
    expect(body.days).toEqual([]);
    expect(f).not.toHaveBeenCalled();
  });

  it('4. 비밀값이 모두 있으면 Cloudflare SQL 1회(POST, 운영자 토큰) · 응답은 화이트리스트만', async () => {
    const f = vi.fn(async () =>
      new Response(
        JSON.stringify({ data: [{ ev: 'page_view', day: '2027-01-02 00:00:00', c: '5' }, { ev: 'x', day: '2027-01-02 00:00:00', c: 1 }], meta: [] }),
        { status: 200 },
      ),
    );
    const env = { OPS_KEY: KEY, CF_ACCOUNT_ID: ACCOUNT, OPS_AE_TOKEN: 'tok', OPS_AE_DATASET: 'repaginate_funnel' };
    const r = await handleOpsSummary({ request: req(`Bearer ${KEY}`), env }, f);
    expect(r.status).toBe(200);
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as unknown as [string, { method: string; headers: Record<string, string>; body: string }];
    expect(url).toBe(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/analytics_engine/sql`);
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect(init.body).toContain('FROM repaginate_funnel');
    const body = (await r.json()) as { configured: boolean; days: unknown[] };
    expect(body).toMatchObject({ configured: true, days: [{ day: '2027-01-02', counts: { page_view: 5 } }] });
    expect(JSON.stringify(body)).not.toContain('tok');
  });

  it('5. 계정 ID 형식이 틀리면 조회하지 않음 · 상류 실패는 502', async () => {
    const f = vi.fn(async () => new Response('no', { status: 500 }));
    const bad = await handleOpsSummary(
      { request: req(`Bearer ${KEY}`), env: { OPS_KEY: KEY, CF_ACCOUNT_ID: '../x', OPS_AE_TOKEN: 't', OPS_AE_DATASET: 'd' } },
      f,
    );
    expect(((await bad.json()) as { configured: boolean }).configured).toBe(false);
    expect(f).not.toHaveBeenCalled();
    const up = await handleOpsSummary(
      { request: req(`Bearer ${KEY}`), env: { OPS_KEY: KEY, CF_ACCOUNT_ID: ACCOUNT, OPS_AE_TOKEN: 't', OPS_AE_DATASET: 'd' } },
      f,
    );
    expect(up.status).toBe(502);
    const thrower = vi.fn(async () => {
      throw new Error('net');
    });
    const up2 = await handleOpsSummary(
      { request: req(`Bearer ${KEY}`), env: { OPS_KEY: KEY, CF_ACCOUNT_ID: ACCOUNT, OPS_AE_TOKEN: 't', OPS_AE_DATASET: 'd' } },
      thrower,
    );
    expect(up2.status).toBe(502);
  });
});
