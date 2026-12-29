// 0029 (497 §4-1 · 492 1~6항): SyncStore/BlobStore/UsagePort의 Cloudflare D1·R2 어댑터. 미연결: functions/ 밖, 배포 영향 0.
// 바인딩 타입은 최소 구조형(D1Like·R2Like)으로 선언해 @cloudflare/workers-types 의존 0. 본문·이메일·토큰 평문 0.
import { LIMITS } from './phase1';
import type { BlobStore, SyncStore, UsagePort } from './http';

export interface D1Result<T = Record<string, unknown>> { results?: T[]; meta?: { changes?: number } }
export interface D1Stmt {
  bind(...v: unknown[]): D1Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}
export interface D1Like { prepare(sql: string): D1Stmt; batch(s: D1Stmt[]): Promise<D1Result[]> }
export interface R2ObjectLike { key: string; uploaded: Date }
export interface R2Like {
  put(key: string, body: Uint8Array): Promise<unknown>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  delete(keys: string | string[]): Promise<void>;
  list(o: { limit?: number; cursor?: string; startAfter?: string }): Promise<{ objects: R2ObjectLike[]; truncated: boolean; cursor?: string }>;
}

const changed = (r: D1Result) => (r.meta?.changes ?? 0) === 1;
/** 월 키 UTC 'YYYY-MM' (R2 과금 월과 같은 기준). */
export const monthKey = (now: number) => new Date(now).toISOString().slice(0, 7);

/**
 * 492 4·6항: D1 문장 대응. 신규 문서 INSERT는 문서 수 조건을 같은 문장에 넣어 countDocs→judgePut→putDocMeta TOCTOU로
 * maxDocs를 넘지 않는다(초과 시 changes 0 → false → http 409, 클라이언트 재시도 시 judgePut 429).
 */
export function createD1Store(db: D1Like, o: { maxDocs?: number } = {}): SyncStore {
  const maxDocs = o.maxDocs ?? LIMITS.maxDocs;
  return {
    async rateHit(k, w) {
      const r = await db.prepare('INSERT INTO rate (key_hmac, window_start, count) VALUES (?, ?, 1) ON CONFLICT(key_hmac, window_start) DO UPDATE SET count = count + 1 RETURNING count').bind(k, w).first<{ count: number }>();
      if (!r) throw new Error('rateHit');
      return r.count;
    },
    async putMagicToken(t, e, x) { await db.prepare('INSERT INTO magic_tokens (token_hmac, email_hmac, expires_at) VALUES (?, ?, ?)').bind(t, e, x).run(); },
    async takeMagicToken(t) {
      const r = await db.prepare('DELETE FROM magic_tokens WHERE token_hmac = ? RETURNING email_hmac, expires_at').bind(t).first<{ email_hmac: string; expires_at: number }>();
      return r ? { emailHmac: r.email_hmac, expiresAt: r.expires_at } : null;
    },
    async upsertUser(e, id, now) {
      await db.prepare('INSERT INTO users (id, email_hmac, created_at) VALUES (?, ?, ?) ON CONFLICT(email_hmac) DO NOTHING').bind(id, e, now).run();
      const r = await db.prepare('SELECT id FROM users WHERE email_hmac = ?').bind(e).first<{ id: string }>();
      if (!r) throw new Error('upsertUser');
      return r.id;
    },
    async putSession(s, u, x) { await db.prepare('INSERT INTO sessions (sid_hmac, user_id, expires_at) VALUES (?, ?, ?)').bind(s, u, x).run(); },
    async getSession(s) {
      const r = await db.prepare('SELECT user_id, expires_at FROM sessions WHERE sid_hmac = ?').bind(s).first<{ user_id: string; expires_at: number }>();
      return r ? { userId: r.user_id, expiresAt: r.expires_at } : null;
    },
    async deleteSession(s) { await db.prepare('DELETE FROM sessions WHERE sid_hmac = ?').bind(s).run(); },
    async listDocs(u) {
      const r = await db.prepare('SELECT id, ver, bytes, updated_at FROM docs WHERE user_id = ? ORDER BY updated_at DESC').bind(u).all<{ id: string; ver: number; bytes: number; updated_at: number }>();
      return (r.results ?? []).map((x) => ({ id: x.id, ver: x.ver, bytes: x.bytes, updatedAt: x.updated_at }));
    },
    async getDocMeta(u, id) {
      const r = await db.prepare('SELECT ver, blob_key FROM docs WHERE user_id = ? AND id = ?').bind(u, id).first<{ ver: number; blob_key: string }>();
      return r ? { ver: r.ver, blobKey: r.blob_key } : null;
    },
    async countDocs(u) {
      const r = await db.prepare('SELECT COUNT(*) AS n FROM docs WHERE user_id = ?').bind(u).first<{ n: number }>();
      return r?.n ?? 0;
    },
    async putDocMeta(u, id, expect, ver, k, bytes, now) {
      if (expect === null) {
        return changed(await db.prepare('INSERT INTO docs (id, user_id, ver, blob_key, bytes, updated_at) SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM docs WHERE user_id = ?) < ? ON CONFLICT(user_id, id) DO NOTHING')
          .bind(id, u, ver, k, bytes, now, u, maxDocs).run());
      }
      return changed(await db.prepare('UPDATE docs SET ver = ?, blob_key = ?, bytes = ?, updated_at = ? WHERE user_id = ? AND id = ? AND ver = ?').bind(ver, k, bytes, now, u, id, expect).run());
    },
    async deleteDoc(u, id) {
      const r = await db.prepare('DELETE FROM docs WHERE user_id = ? AND id = ? RETURNING ver, blob_key').bind(u, id).first<{ ver: number; blob_key: string }>();
      return r ? { ver: r.ver, blobKey: r.blob_key } : null;
    },
    async deleteUser(u) {
      // 492 4항: CASCADE는 RETURNING을 주지 않으므로 SELECT→DELETE를 한 batch(트랜잭션)로. 495: D1 FK 기본 ON.
      const [sel] = await db.batch([
        db.prepare('SELECT id, blob_key FROM docs WHERE user_id = ?').bind(u),
        db.prepare('DELETE FROM users WHERE id = ?').bind(u),
      ]);
      return ((sel.results ?? []) as Array<{ id: string; blob_key: string }>).map((x) => ({ id: x.id, blobKey: x.blob_key }));
    },
  };
}

/** 492 3항: R2 Class A 자체 카운터. 실패는 삼킴(496: 카운터 실패 = warn only, 업로드 응답 불변). */
export async function bumpClassA(db: D1Like, now: number, n = 1): Promise<void> {
  await db.prepare('INSERT INTO usage_month (month, class_a) VALUES (?, ?) ON CONFLICT(month) DO UPDATE SET class_a = class_a + excluded.class_a').bind(monthKey(now), n).run();
}

export function createR2Blobs(bucket: R2Like, o: { onClassA?: () => Promise<void>; warn?: (w: { event: 'class_a_counter_failed'; at: number }) => void; now?: () => number } = {}): BlobStore {
  const now = o.now ?? Date.now;
  return {
    async put(k, body) {
      await bucket.put(k, body);
      if (o.onClassA) {
        try { await o.onClassA(); } catch { try { (o.warn ?? ((w) => console.warn(JSON.stringify(w))))({ event: 'class_a_counter_failed', at: now() }); } catch { /* 관측 실패 무시 */ } }
      }
    },
    async get(k) { const r = await bucket.get(k); return r ? new Uint8Array(await r.arrayBuffer()) : null; },
    async delete(k) { await bucket.delete(k); },
  };
}

/** 492 2·3항: storedBytes = D1 SUM(bytes), monthClassA = usage_month. 성공값만 TTL 60초 캐시(실패는 캐시 안 함 → http fail-closed 유지). */
export function createD1Usage(db: D1Like, o: { ttlMs?: number } = {}): UsagePort {
  const ttl = o.ttlMs ?? 60_000;
  let cache: { at: number; v: { storedBytes: number; monthClassA: number } } | null = null;
  return {
    async totals(now) {
      if (cache && now - cache.at < ttl && now >= cache.at) return cache.v;
      const [a, b] = await db.batch([
        db.prepare('SELECT COALESCE(SUM(bytes), 0) AS s FROM docs'),
        db.prepare('SELECT class_a FROM usage_month WHERE month = ?').bind(monthKey(now)),
      ]);
      const v = { storedBytes: Number((a.results?.[0] as { s?: number } | undefined)?.s ?? 0), monthClassA: Number((b.results?.[0] as { class_a?: number } | undefined)?.class_a ?? 0) };
      cache = { at: now, v };
      return v;
    },
  };
}
