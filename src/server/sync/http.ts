// Phase 1 HTTP 처리층 (352 §2-1 0012, 348 MED-348-6·7·8 + LOW) — Web 표준 Request/Response만 사용, 의존성 0.
// Hono 라우터에는 app.all('/api/*', (c) => handle(c.req.raw)) 한 줄로 마운트(Hono 도입은 별도 커밋·감사). 미연결: functions/ 밖, 배포 영향 0.
// 본문은 E2EE blob 그대로 R2 포트에 저장, 서버는 해석·로그하지 않는다.
import { CLEAR_COOKIE, LIMITS, hmacHex, judgePut, judgeRate, matchRoute, normalizeEmail, sessionCookie } from './phase1';

/** D1 어댑터 포트 — 모든 키는 HMAC 해시. */
export interface SyncStore {
  rateHit(keyHmac: string, windowStart: number): Promise<number>; // 증가 후 count 반환
  putMagicToken(tokenHmac: string, emailHmac: string, expiresAt: number): Promise<void>;
  /** 1회용: 조회와 DELETE를 원자적으로(D1: DELETE … RETURNING). */
  takeMagicToken(tokenHmac: string): Promise<{ emailHmac: string; expiresAt: number } | null>;
  upsertUser(emailHmac: string, newId: string, now: number): Promise<string>;
  putSession(sidHmac: string, userId: string, expiresAt: number): Promise<void>;
  getSession(sidHmac: string): Promise<{ userId: string; expiresAt: number } | null>;
  deleteSession(sidHmac: string): Promise<void>;
  listDocs(userId: string): Promise<Array<{ id: string; ver: number; bytes: number; updatedAt: number }>>;
  getDocMeta(userId: string, id: string): Promise<{ ver: number } | null>;
  countDocs(userId: string): Promise<number>;
  putDocMeta(userId: string, id: string, ver: number, bytes: number, now: number): Promise<void>;
  deleteDoc(userId: string, id: string): Promise<boolean>;
  deleteUser(userId: string): Promise<string[]>; // CASCADE, 삭제된 문서 id 반환
}
/** R2 어댑터 포트 — 키는 `${userId}/${docId}`. */
export interface BlobStore {
  put(key: string, body: Uint8Array): Promise<void>;
  get(key: string): Promise<Uint8Array | null>;
  delete(key: string): Promise<void>;
}
export interface Mailer { sendMagicLink(email: string, token: string): Promise<void> }

export interface SyncDeps {
  store: SyncStore;
  blobs: BlobStore;
  mailer: Mailer;
  secret: string;
  origin: string; // 예: https://repaginate.app
  now?: () => number; // ms
  random?: (n: number) => Uint8Array;
}

export const SID_RE = /^[A-Za-z0-9_-]{22,}$/; // MED-348-8

const b64url = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const csprng = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** 32바이트 CSPRNG → base64url 43자. */
export function newSid(random: (n: number) => Uint8Array = csprng): string {
  const s = b64url(random(32));
  if (!SID_RE.test(s)) throw new Error('sid entropy');
  return s;
}

/** MED-348-6: 상태 변경 요청은 Origin 일치 또는 Sec-Fetch-Site: same-origin 필수. */
export function checkOrigin(req: Request, origin: string): boolean {
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  const o = req.headers.get('Origin');
  if (o !== null) return o === origin;
  return req.headers.get('Sec-Fetch-Site') === 'same-origin';
}

/** MED-348-6: auth.* 는 application/json 강제(단순 폼 POST CSRF 차단). */
export function isJson(req: Request): boolean {
  const ct = (req.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase();
  return ct === 'application/json';
}

/** MED-348-7: `"3"` · `W/"3"` · (하위호환) `3` → '3'. 없음 → null, 형식 오류 → 'bad'. */
export function parseIfMatch(h: string | null): string | null | 'bad' {
  if (h === null) return null;
  const m = /^\s*(?:W\/)?"(\d+)"\s*$/.exec(h) ?? /^\s*(\d+)\s*$/.exec(h);
  return m ? m[1] : 'bad';
}
export const etag = (ver: number) => `"${ver}"`;

export function readSid(req: Request): string | null {
  for (const part of (req.headers.get('Cookie') ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === 'rp_sid') { const s = v.join('='); return SID_RE.test(s) ? s : null; }
  }
  return null;
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
const err = (status: number, code: string) => json(status, { error: code });

export function createSyncHandler(d: SyncDeps): (req: Request) => Promise<Response> {
  const now = d.now ?? Date.now;
  const random = d.random ?? csprng;
  const H = (v: string) => hmacHex(d.secret, v);

  async function overLimit(key: string): Promise<boolean> {
    const w = Math.floor(now() / 3_600_000) * 3_600_000;
    return judgeRate((await d.store.rateHit(await H(key), w)) - 1) === 429;
  }

  return async (req) => {
    const url = new URL(req.url);
    const r = matchRoute(req.method, url.pathname);
    if (!r) return err(404, 'not_found');
    if (!checkOrigin(req, d.origin)) return err(403, 'origin');

    if (r.id === 'auth.request' || r.id === 'auth.verify') {
      if (!isJson(req)) return err(415, 'content_type');
      let body: Record<string, unknown>;
      try { body = (await req.json()) as Record<string, unknown>; } catch { return err(400, 'json'); }
      if (r.id === 'auth.request') {
        const email = typeof body.email === 'string' ? normalizeEmail(body.email) : null;
        if (!email) return err(400, 'email');
        const ip = req.headers.get('CF-Connecting-IP') ?? '';
        const eh = await H(`email:${email}`);
        // 304: 이메일 HMAC·IP 해시 키 각각 시간당 5회
        if ((await overLimit(`rate:e:${eh}`)) || (ip && (await overLimit(`rate:ip:${ip}`)))) return err(429, 'rate_limited');
        const token = b64url(random(32));
        await d.store.putMagicToken(await H(`tok:${token}`), eh, now() + LIMITS.magicLinkTtlMin * 60_000);
        await d.mailer.sendMagicLink(email, token);
        return json(202, { ok: true }); // 가입 여부 비노출
      }
      const token = typeof body.token === 'string' ? body.token : '';
      if (!SID_RE.test(token)) return err(400, 'token');
      const t = await d.store.takeMagicToken(await H(`tok:${token}`)); // 1회용 DELETE
      if (!t || t.expiresAt <= now()) return err(401, 'token');
      const userId = await d.store.upsertUser(t.emailHmac, b64url(random(16)), now());
      const old = readSid(req);
      if (old) await d.store.deleteSession(await H(`sid:${old}`)); // 세션 회전
      const sid = newSid(random);
      await d.store.putSession(await H(`sid:${sid}`), userId, now() + LIMITS.sessionDays * 86_400_000);
      return new Response(null, { status: 204, headers: { 'Set-Cookie': sessionCookie(sid), 'Cache-Control': 'no-store' } });
    }

    const sid = readSid(req);
    const sidH = sid ? await H(`sid:${sid}`) : null;
    const s = sidH ? await d.store.getSession(sidH) : null;
    if (!s || s.expiresAt <= now()) return err(401, 'session');
    const uid = s.userId;
    const key = (id: string) => `${uid}/${id}`;

    switch (r.id) {
      case 'auth.logout':
        await d.store.deleteSession(sidH as string);
        return new Response(null, { status: 204, headers: { 'Set-Cookie': CLEAR_COOKIE } });
      case 'docs.list':
        return json(200, { docs: await d.store.listDocs(uid) });
      case 'docs.get': {
        const m = await d.store.getDocMeta(uid, r.params.id);
        const b = m ? await d.blobs.get(key(r.params.id)) : null;
        if (!m || !b) return err(404, 'not_found');
        return new Response(b.slice().buffer as ArrayBuffer, { status: 200, headers: { 'Content-Type': 'application/octet-stream', ETag: etag(m.ver), 'Cache-Control': 'no-store' } });
      }
      case 'docs.put': {
        const im = parseIfMatch(req.headers.get('If-Match'));
        if (im === 'bad') return err(400, 'if_match');
        const declared = Number(req.headers.get('Content-Length') ?? NaN);
        if (declared > LIMITS.maxDocBytes) return err(413, 'too_large'); // 수신 전 조기 거절
        const body = new Uint8Array(await req.arrayBuffer()); // LOW: 실수신 바이트로 판정
        const m = await d.store.getDocMeta(uid, r.params.id);
        const v = judgePut({ bytes: body.byteLength, docCount: await d.store.countDocs(uid), exists: !!m, currentVer: m?.ver ?? null, ifMatch: im });
        if (v.status === 413) return err(413, 'too_large');
        if (v.status === 429) return err(429, 'doc_quota'); // LOW: rate_limited와 코드 분리
        if (v.status === 428) return err(428, 'if_match_required');
        if (v.status === 409) return err(409, 'conflict');
        await d.blobs.put(key(r.params.id), body);
        await d.store.putDocMeta(uid, r.params.id, v.nextVer as number, body.byteLength, now());
        return json(v.status, { ver: v.nextVer }, { ETag: etag(v.nextVer as number) });
      }
      case 'docs.delete': {
        if (!(await d.store.deleteDoc(uid, r.params.id))) return err(404, 'not_found');
        await d.blobs.delete(key(r.params.id));
        return new Response(null, { status: 204 });
      }
      case 'account.delete': {
        for (const id of await d.store.deleteUser(uid)) await d.blobs.delete(key(id));
        return new Response(null, { status: 204, headers: { 'Set-Cookie': CLEAR_COOKIE } });
      }
    }
    return err(404, 'not_found');
  };
}
