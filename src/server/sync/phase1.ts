// Phase 1 옵트인 클라우드 서버 골격 (302·304·311·314 ③) — 라우트·스키마·순수 판정만. 미연결: functions/ 밖, 배포 영향 0.
// 문서 본문은 E2EE blob(R2)으로만 다루며 서버는 내용을 해석·로그하지 않는다(301 SG 내용 0 로그).

export const LIMITS = {
  maxDocBytes: 96 * 1024, // 304: Free 문서당 96 KiB → 413
  maxDocs: 200, // 304: 계정당 200문서 → 429
  sessionDays: 30, // 302: HttpOnly 쿠키 30일
  magicLinkTtlMin: 15,
  authRequestsPerHour: 5, // 304: 레이트 리밋(이메일 HMAC·IP 해시 각각)
} as const;

export type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
export type RouteId =
  | 'auth.request'
  | 'auth.verify'
  | 'auth.logout'
  | 'docs.list'
  | 'docs.get'
  | 'docs.put'
  | 'docs.delete'
  | 'account.delete';

export const ROUTES: ReadonlyArray<{ id: RouteId; method: Method; pattern: string; auth: boolean }> = [
  { id: 'auth.request', method: 'POST', pattern: '/api/auth/request', auth: false },
  { id: 'auth.verify', method: 'POST', pattern: '/api/auth/verify', auth: false },
  { id: 'auth.logout', method: 'POST', pattern: '/api/auth/logout', auth: true },
  { id: 'docs.list', method: 'GET', pattern: '/api/docs', auth: true },
  { id: 'docs.get', method: 'GET', pattern: '/api/docs/:id', auth: true },
  { id: 'docs.put', method: 'PUT', pattern: '/api/docs/:id', auth: true },
  { id: 'docs.delete', method: 'DELETE', pattern: '/api/docs/:id', auth: true },
  { id: 'account.delete', method: 'DELETE', pattern: '/api/account', auth: true },
];

const DOC_ID = /^[A-Za-z0-9_-]{16,32}$/;

export function matchRoute(method: string, path: string): { id: RouteId; params: Record<string, string> } | null {
  for (const r of ROUTES) {
    if (r.method !== method) continue;
    const a = r.pattern.split('/');
    const b = path.split('/');
    if (a.length !== b.length) continue;
    const params: Record<string, string> = {};
    let ok = true;
    for (let i = 0; i < a.length; i++) {
      if (a[i].startsWith(':')) {
        if (!DOC_ID.test(b[i])) { ok = false; break; }
        params[a[i].slice(1)] = b[i];
      } else if (a[i] !== b[i]) { ok = false; break; }
    }
    if (ok) return { id: r.id, params };
  }
  return null;
}

/** D1 스키마 — 이메일·토큰·세션은 HMAC 해시만 저장(304·311 P-4 가명정보). 본문 컬럼 없음. */
export const D1_SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email_hmac TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS magic_tokens (
  token_hmac TEXT PRIMARY KEY,
  email_hmac TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  sid_hmac TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS docs (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ver INTEGER NOT NULL,
  blob_key TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE TABLE IF NOT EXISTS rate (
  key_hmac TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (key_hmac, window_start)
);
`.trim();

/** HMAC-SHA256 hex. 평문 토큰·이메일은 이 함수 밖에 저장하지 않는다. */
export async function hmacHex(secret: string, value: string): Promise<string> {
  if (secret.length < 32) throw new Error('AUTH_SECRET too short');
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(value)));
  return Array.from(sig, (x) => x.toString(16).padStart(2, '0')).join('');
}

export function normalizeEmail(raw: string): string | null {
  const e = raw.trim().toLowerCase();
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

export function sessionCookie(sid: string): string {
  return `rp_sid=${sid}; Path=/api; HttpOnly; Secure; SameSite=Lax; Max-Age=${LIMITS.sessionDays * 86400}`;
}
export const CLEAR_COOKIE = 'rp_sid=; Path=/api; HttpOnly; Secure; SameSite=Lax; Max-Age=0';

/** PUT /api/docs/:id 판정 — 413(크기) · 429(문서 수) · 428/409(낙관적 잠금, 304 양쪽 보존은 클라이언트). */
export function judgePut(i: {
  bytes: number;
  docCount: number;
  exists: boolean;
  currentVer: number | null;
  ifMatch: string | null;
}): { status: 200 | 201 | 409 | 413 | 428 | 429; nextVer?: number } {
  if (!Number.isInteger(i.bytes) || i.bytes <= 0 || i.bytes > LIMITS.maxDocBytes) return { status: 413 };
  if (!i.exists) {
    if (i.docCount >= LIMITS.maxDocs) return { status: 429 };
    if (i.ifMatch !== null && i.ifMatch !== '0') return { status: 409 };
    return { status: 201, nextVer: 1 };
  }
  if (i.ifMatch === null) return { status: 428 };
  if (!/^\d+$/.test(i.ifMatch) || Number(i.ifMatch) !== i.currentVer) return { status: 409 };
  return { status: 200, nextVer: (i.currentVer as number) + 1 };
}

/** 고정 창 레이트 리밋 판정(1시간). */
export function judgeRate(count: number, limit: number = LIMITS.authRequestsPerHour): 'ok' | 429 {
  return count < limit ? 'ok' : 429;
}
