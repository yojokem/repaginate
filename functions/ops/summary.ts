// Cloudflare Pages Function — GET /ops/summary (1212 · 1215 §4 /ops 운영자 관리 페이지 1차)
// 운영자 키 잠금 + 최근 14일 익명 집계(이벤트 × 일자 건수)만 돌려준다. 쓰기 0 · 결제 0 · 외부 발신 0 · Zero-PII.
// 비밀값(운영자 콘솔에서만 설정): OPS_KEY(32자 이상, 무작위 32바이트 값 권장) · CF_ACCOUNT_ID · OPS_AE_TOKEN(Analytics 읽기 전용) · OPS_AE_DATASET.
// OPS_KEY가 없으면 이 경로는 없는 것처럼 404로 답한다(기본 잠김).
import { buildAeSummaryQuery, constantTimeEqual, aeRowsToDays, OPS_WINDOW_DAYS } from '../../src/ops/ops-metrics';

export interface OpsEnv {
  OPS_KEY?: string;
  CF_ACCOUNT_ID?: string;
  OPS_AE_TOKEN?: string;
  OPS_AE_DATASET?: string;
}

type FetchLike = (input: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<Response>;

const MIN_KEY_LENGTH = 32; // 0181 (1232 §4): 속도 제한이 없어도 추측할 수 없도록 무작위 32바이트(base64 43자) 값을 쓴다
const ACCOUNT_RE = /^[a-f0-9]{32}$/;
const BASE_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex',
  'X-Content-Type-Options': 'nosniff',
} as const;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...BASE_HEADERS, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function bearer(req: Request): string {
  const h = req.headers.get('Authorization') ?? '';
  return h.startsWith('Bearer ') ? h.slice(7) : '';
}

export async function handleOpsSummary(ctx: { request: Request; env: OpsEnv }, fetchImpl: FetchLike): Promise<Response> {
  const key = ctx.env.OPS_KEY ?? '';
  if (key.length < MIN_KEY_LENGTH) return new Response(null, { status: 404, headers: BASE_HEADERS });
  if (!constantTimeEqual(bearer(ctx.request), key)) return json(401, { error: 'denied' });

  const generatedAt = new Date().toISOString();
  const account = ctx.env.CF_ACCOUNT_ID ?? '';
  const token = ctx.env.OPS_AE_TOKEN ?? '';
  const query = buildAeSummaryQuery(ctx.env.OPS_AE_DATASET ?? '', OPS_WINDOW_DAYS);
  if (!ACCOUNT_RE.test(account) || !token || !query) {
    return json(200, { configured: false, generatedAt, days: [] });
  }
  try {
    // 읽기 전용 집계 조회 1건(운영자 토큰). 사용자 데이터는 보내지 않는다.
    const res = await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'text/plain' },
      body: query,
    });
    if (!res.ok) return json(502, { configured: true, generatedAt, days: [], error: 'upstream' });
    const data = (await res.json()) as { data?: unknown };
    return json(200, { configured: true, generatedAt, days: aeRowsToDays(data?.data) });
  } catch {
    return json(502, { configured: true, generatedAt, days: [], error: 'upstream' });
  }
}

export const onRequestGet = (ctx: { request: Request; env: OpsEnv }): Promise<Response> =>
  handleOpsSummary(ctx, (input, init) => fetch(input, init));
