import { describe, expect, it, vi } from 'vitest';
import { onRequestPost } from '../../functions/e';

// 0179 (MED-1222-3 · 1223 §2): POST /e 출처 확인 + 본문 선판정. 거절도 항상 같은 204.
const BODY = JSON.stringify({ ev: 'page_view' });
const APP = 'https://repaginate.app';
const PREVIEW = 'https://repaginate.pages.dev';

async function send(request: Request, E_ALLOWED_ORIGINS?: string) {
  const writeDataPoint = vi.fn();
  const res = await onRequestPost({ request, env: { FUNNEL_AE: { writeDataPoint }, E_ALLOWED_ORIGINS } });
  expect(res.status).toBe(204);
  expect(res.headers.get('Cache-Control')).toBe('no-store');
  return writeDataPoint.mock.calls.length;
}
const req = (headers: Record<string, string>) => new Request(`${APP}/e`, { method: 'POST', headers, body: BODY });

/** 헤더·본문 접근을 세는 가짜 Request. chunks는 당겨 갈 때만 만들어진다. */
function fakeReq(headers: Record<string, string>, chunk: number) {
  const seen = { opened: 0, pulled: 0, cancelled: 0 };
  const reader = {
    read: async () => {
      seen.pulled += 1;
      if (seen.pulled > 1000) return { done: true, value: undefined };
      return { done: false, value: new Uint8Array(chunk).fill(32) };
    },
    cancel: async () => {
      seen.cancelled += 1;
    },
  };
  const text = vi.fn(async () => BODY);
  const body = {
    getReader: () => {
      seen.opened += 1;
      return reader;
    },
  };
  return { seen, text, request: { headers: new Headers(headers), body, text } as unknown as Request };
}

describe('0179 POST /e 출처 확인', () => {
  it('1. 운영 출처와 정확히 같으면 기록 1회', async () => {
    expect(await send(req({ Origin: APP }))).toBe(1);
  });

  it('2. 다른 출처·비슷한 출처·null은 기록 0회', async () => {
    for (const Origin of ['https://evil.example', `${APP}.evil.example`, 'http://repaginate.app', `${APP}:8443`, 'https://x.repaginate.app', 'null', '']) {
      expect(await send(req({ Origin }))).toBe(0);
    }
  });

  it('3. Origin이 다르면 Sec-Fetch-Site: same-origin이어도 기록 0회', async () => {
    expect(await send(req({ Origin: 'https://evil.example', 'Sec-Fetch-Site': 'same-origin' }))).toBe(0);
  });

  it('4. Origin 없음: same-origin만 기록, 그 외와 헤더 없음은 0회', async () => {
    expect(await send(req({ 'Sec-Fetch-Site': 'same-origin' }))).toBe(1);
    for (const site of ['cross-site', 'same-site', 'none']) expect(await send(req({ 'Sec-Fetch-Site': site }))).toBe(0);
    expect(await send(req({}))).toBe(0);
  });

  it('5. 미리보기 출처는 환경변수에 적었을 때만 기록', async () => {
    expect(await send(req({ Origin: PREVIEW }))).toBe(0);
    expect(await send(req({ Origin: PREVIEW }), ` https://a.example , ${PREVIEW} `)).toBe(1);
    expect(await send(req({ Origin: '' }), ',')).toBe(0);
    expect(await send(req({ Origin: 'https://b.pages.dev' }), '*')).toBe(0);
  });
});

describe('0179 POST /e 본문 선판정', () => {
  it('6. Content-Length 10000이면 본문을 열지 않는다', async () => {
    const f = fakeReq({ Origin: APP, 'Content-Length': '10000' }, 1);
    expect(await send(f.request)).toBe(0);
    expect(f.seen.opened).toBe(0);
    expect(f.text).not.toHaveBeenCalled();
  });

  it('7. 길이 헤더 없는 큰 스트림은 257바이트에서 멈추고 취소한다', async () => {
    const f = fakeReq({ Origin: APP }, 1);
    expect(await send(f.request)).toBe(0);
    expect(f.seen.pulled).toBe(257);
    expect(f.seen.cancelled).toBe(1);
    expect(f.text).not.toHaveBeenCalled();
  });

  it('8. 길이 헤더가 거짓이어도 실제 바이트로 멈춘다', async () => {
    const f = fakeReq({ Origin: APP, 'Content-Length': '10' }, 200);
    expect(await send(f.request)).toBe(0);
    expect(f.seen.pulled).toBe(2);
  });

  it('9. 출처가 다르면 본문을 열지 않는다', async () => {
    const f = fakeReq({ Origin: 'https://evil.example' }, 1);
    expect(await send(f.request)).toBe(0);
    expect(f.seen.opened).toBe(0);
  });
});
