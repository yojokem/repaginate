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
  getDocMeta(userId: string, id: string): Promise<{ ver: number; blobKey: string } | null>;
  countDocs(userId: string): Promise<number>;
  /**
   * MED-358-3: 조건부 기록. expectVer=null → 행이 없을 때만 INSERT, 숫자 → ver=expectVer일 때만 UPDATE.
   * D1: INSERT … ON CONFLICT DO NOTHING / UPDATE … SET ver=?, blob_key=? … WHERE ver = ? — changes 0이면 false(→ 409).
   * MED-364-1: blobKey를 같은 문장에서 함께 기록(메타와 blob 키가 어긋나지 않음).
   */
  putDocMeta(userId: string, id: string, expectVer: number | null, ver: number, blobKey: string, bytes: number, now: number): Promise<boolean>;
  deleteDoc(userId: string, id: string): Promise<{ ver: number; blobKey: string } | null>; // 삭제된 행(RETURNING), 없으면 null
  deleteUser(userId: string): Promise<Array<{ id: string; blobKey: string }>>; // CASCADE, 삭제된 문서 반환
}
/** R2 어댑터 포트 — 키는 `${userId}/${docId}/${ver}-${nonce}`(MED-364-1: 요청마다 고유, 같은 버전으로 경쟁해도 서로의 blob을 덮거나 지우지 않음). */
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
  /** 0023: 정리 실패로 남은 blob 키 보고(로그·큐용, 선택). 본문·이메일은 넘기지 않는다. */
  onOrphan?: (key: string) => void;
  /** LOW-358-4 (311 P-3): 전역 사용량 포트. 어댑터는 반드시 연결(R2 총량·월 Class A). 미연결이면 전역 판정 생략(테스트·로컬). */
  usage?: UsagePort;
  /** LOW-464-1·463 §5-2: 구조화 경고 1줄(userId·키·시각만, 본문·이메일 제외, 보존 7일). 기본 console.warn. */
  warn?: (w: SyncWarn) => void;
}

export interface UsagePort { totals(now: number): Promise<{ storedBytes: number; monthClassA: number }> }
/** LOW-468-2: 이벤트별 키 의미를 필드명으로 분리(global_quota = 문서 id, recorded_after_error = blob 키). */
export type SyncWarn =
  | { event: 'global_quota'; userId: string; docId: string; at: number }
  | { event: 'meta_put_recorded_after_error'; userId: string; blobKey: string; at: number };

/** LOW-358-4 (311 P-3): 고정비 $0 방어 전역 킬스위치. 수치는 CF 무료 한도(R2 10 GB·Class A 100만/월) 공식 재확인 전 잠정. */
export const GLOBAL = { storedBytes: 8_000_000_000, monthClassA: 800_000 } as const;

/** true = 신규 업로드 차단(429). 기존 내려받기·삭제는 막지 않는다. */
export function overGlobal(t: { storedBytes: number; monthClassA: number }, incoming: number, g: { storedBytes: number; monthClassA: number } = GLOBAL): boolean {
  return t.storedBytes + incoming > g.storedBytes || t.monthClassA >= g.monthClassA;
}

/** 0023: orphan nonce blob 보존 기한. 이보다 오래됐고 메타가 가리키지 않는 키만 정리 대상. */
export const ORPHAN_TTL_MS = 24 * 3_600_000;

/**
 * 0023: R2 정리 작업(cron·lifecycle)용 순수 판정. 메타가 가리키는 키(liveKey)는 절대 대상 아님,
 * 업로드 후 TTL 미만도 대상 아님(진행 중 PUT의 blob 보호). 키 형식이 다르면 대상 아님(보수적).
 */
export function isSweepableOrphan(key: string, liveKey: string | null, uploadedAt: number, now: number, ttlMs = ORPHAN_TTL_MS): boolean {
  if (key === liveKey) return false;
  if (!/^[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/\d+-[A-Za-z0-9_-]{16}$/.test(key)) return false;
  return now - uploadedAt >= ttlMs;
}

export const SID_RE = /^[A-Za-z0-9_-]{22,}$/; // MED-348-8

/** MED-358-1·2: 304/311 채택 수치. 고정 창. */
export const RATE = {
  authIp: { windowMs: 10 * 60_000, limit: 5 }, // 로그인 IP 해시당 5회/10분
  authEmail: { windowMs: 3_600_000, limit: 3 }, // 이메일 HMAC당 3회/시간
  put: { windowMs: 3_600_000, limit: 60 }, // /sync PUT 계정당 60회/시간
} as const;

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

/**
 * MED-348-7: `"3"` · `W/"3"` · (하위호환) `3` → '3'. 없음 → null, 형식 오류 → 'bad'.
 * LOW-358-1: RFC 9110 If-Match는 강한 비교지만 ETag가 정수 버전 하나뿐이라 W/ 수용은 의도된 관대함(약한 ETag를 송출하지 않음).
 */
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

/** LOW-358-2: Content-Length 유무와 무관하게 limit+1 바이트에서 수신 중단. 초과 → null. */
export async function readCapped(req: Request, limit: number): Promise<Uint8Array | null> {
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > limit) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const out = new Uint8Array(n);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.byteLength; }
  return out;
}

export function createSyncHandler(d: SyncDeps): (req: Request) => Promise<Response> {
  const now = d.now ?? Date.now;
  const random = d.random ?? csprng;
  const H = (v: string) => hmacHex(d.secret, v);
  const sink = d.warn ?? ((w: SyncWarn) => console.warn(JSON.stringify(w)));
  /** LOW-468-3: 관측 경로는 응답을 바꾸지 않는다. 주입한 warn이 던져도 삼킨다. */
  const warn = (w: SyncWarn): void => { try { sink(w); } catch { /* 관측 실패 무시 */ } };
  /** 0027 (LOW-476-1): orphan 보고도 관측 경로. 주입한 onOrphan이 던져도 응답·원래 예외를 바꾸지 않는다(어댑터 쪽 try 규칙과 이중 안전). */
  const orphan = (key: string): void => { try { d.onOrphan?.(key); } catch { /* 관측 실패 무시 */ } };
  /** 0023: blob 정리는 최선 노력. 실패해도 이미 확정된 응답을 바꾸지 않고 키만 보고(GET은 메타 키만 읽으므로 잔존 blob은 무시됨). */
  async function dropBlob(key: string): Promise<void> {
    try { await d.blobs.delete(key); } catch { orphan(key); }
  }

  async function overLimit(key: string, rule: { windowMs: number; limit: number }): Promise<boolean> {
    const w = Math.floor(now() / rule.windowMs) * rule.windowMs;
    return judgeRate((await d.store.rateHit(await H(key), w)) - 1, rule.limit) === 429;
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
        // MED-358-1: IP 해시 5회/10분 · 이메일 HMAC 3회/시간(304·311)
        if ((ip && (await overLimit(`rate:ip:${ip}`, RATE.authIp))) || (await overLimit(`rate:e:${eh}`, RATE.authEmail))) return err(429, 'rate_limited');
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
    const blobKey = (id: string, ver: number) => `${uid}/${id}/${ver}-${b64url(random(12))}`; // MED-364-1

    switch (r.id) {
      case 'auth.logout':
        await d.store.deleteSession(sidH as string);
        return new Response(null, { status: 204, headers: { 'Set-Cookie': CLEAR_COOKIE } });
      case 'docs.list':
        return json(200, { docs: await d.store.listDocs(uid) });
      case 'docs.get': {
        let m = await d.store.getDocMeta(uid, r.params.id);
        let b = m ? await d.blobs.get(m.blobKey) : null;
        if (m && !b) {
          // LOW-371-1(0022 이식): 옛 메타를 읽은 직후 승리한 PUT이 이전 blob을 지운 경우. 메타 1회 재조회, 키가 바뀌었을 때만 재시도.
          const m2 = await d.store.getDocMeta(uid, r.params.id);
          if (m2 && m2.blobKey !== m.blobKey) { m = m2; b = await d.blobs.get(m2.blobKey); }
        }
        if (!m || !b) return err(404, 'not_found');
        return new Response(b.slice().buffer as ArrayBuffer, { status: 200, headers: { 'Content-Type': 'application/octet-stream', ETag: etag(m.ver), 'Cache-Control': 'no-store' } });
      }
      case 'docs.put': {
        const im = parseIfMatch(req.headers.get('If-Match'));
        if (im === 'bad') return err(400, 'if_match');
        if (await overLimit(`rate:put:${uid}`, RATE.put)) return err(429, 'rate_limited'); // MED-358-2
        const declared = Number(req.headers.get('Content-Length') ?? NaN);
        if (declared > LIMITS.maxDocBytes) return err(413, 'too_large'); // 수신 전 조기 거절
        const body = await readCapped(req, LIMITS.maxDocBytes); // LOW-358-2: 상한 스트림 읽기
        if (body === null) return err(413, 'too_large');
        if (d.usage) {
          // LOW-358-4: 전역 상한 도달 시 PUT만 429. 사용량 조회 실패는 차단(fail-closed, 비용 방어 우선).
          let blocked: boolean;
          try { blocked = overGlobal(await d.usage.totals(now()), body.byteLength); } catch { blocked = true; }
          if (blocked) {
            warn({ event: 'global_quota', userId: uid, docId: r.params.id, at: now() });
            return json(429, { error: 'global_quota' }, { 'Retry-After': '3600' });
          }
        }
        const m = await d.store.getDocMeta(uid, r.params.id);
        const v = judgePut({ bytes: body.byteLength, docCount: await d.store.countDocs(uid), exists: !!m, currentVer: m?.ver ?? null, ifMatch: im });
        if (v.status === 413) return err(413, 'too_large');
        if (v.status === 429) return err(429, 'doc_quota'); // LOW: rate_limited와 코드 분리
        if (v.status === 428) return err(428, 'if_match_required');
        if (v.status === 409) return err(409, 'conflict');
        // MED-358-3·364-1: 요청 고유 키에 먼저 쓰고, 메타(ver+blobKey)는 조건부로 확정. 지면 자기 키만 지우고 409.
        const next = v.nextVer as number;
        const k = blobKey(r.params.id, next);
        await d.blobs.put(k, body);
        let won: boolean;
        try { won = await d.store.putDocMeta(uid, r.params.id, m ? m.ver : null, next, k, body.byteLength, now()); }
        catch (e) {
          // 0023b (LOW-461-1): 모호 실패(기록됐는데 예외)일 수 있으니 메타 1회 재조회 후에만 k 회수.
          let cur: { ver: number; blobKey: string } | null;
          try { cur = await d.store.getDocMeta(uid, r.params.id); }
          catch { orphan(k); throw e; } // 판정 불가: k 보존, sweep(liveKey 제외)에 맡김
          if (cur?.blobKey !== k) { await dropBlob(k); throw e; } // 미기록 확정: 자기 blob 회수 후 전파
          warn({ event: 'meta_put_recorded_after_error', userId: uid, blobKey: k, at: now() }); // LOW-464-1: 응답 유실 빈도 관측
          won = true; // 기록 확정: k 보존, 이하 정상 경로(이전 blob 정리 후 200/201)
        }
        if (!won) {
          await dropBlob(k);
          return err(409, 'conflict');
        }
        if (m) await dropBlob(m.blobKey); // 이전 버전 정리(메타가 가리키던 키), 실패해도 200/201 유지
        return json(v.status, { ver: next }, { ETag: etag(next) });
      }
      case 'docs.delete': {
        const gone = await d.store.deleteDoc(uid, r.params.id);
        if (!gone) return err(404, 'not_found');
        await dropBlob(gone.blobKey);
        return new Response(null, { status: 204 });
      }
      case 'account.delete': {
        for (const g of await d.store.deleteUser(uid)) await dropBlob(g.blobKey);
        return new Response(null, { status: 204, headers: { 'Set-Cookie': CLEAR_COOKIE } });
      }
    }
    return err(404, 'not_found');
  };
}
