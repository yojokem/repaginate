import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { D1_SCHEMA, LIMITS } from '../../src/server/sync/phase1';
import { createSyncHandler } from '../../src/server/sync/http';
import { bumpClassA, createD1Store, createD1Usage, createR2Blobs, monthKey, type D1Like, type D1Stmt, type R2Like } from '../../src/server/sync/d1-store';
import { runSweep } from '../../src/server/sync/sweep';
import worker from '../../src/server/sync/sweep-worker';

/** node:sqlite 위 최소 D1 shim(실제 SQL 실행). batch = 트랜잭션. */
function d1(): D1Like & { raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON;');
  raw.exec(readFileSync('migrations/0001_init.sql', 'utf8'));
  raw.exec(readFileSync('migrations/0002_usage_sweep.sql', 'utf8'));
  const mk = (sql: string, args: unknown[] = []): D1Stmt => ({
    bind: (...v) => mk(sql, v),
    async first<T>() { return (raw.prepare(sql).get(...(args as never[])) ?? null) as T | null; },
    async all<T>() { return { results: raw.prepare(sql).all(...(args as never[])) as T[] }; },
    async run() { const r = raw.prepare(sql).run(...(args as never[])); return { meta: { changes: Number(r.changes) } }; },
  });
  return {
    raw,
    prepare: (sql) => mk(sql),
    async batch(ss) {
      raw.exec('BEGIN');
      try {
        const out = [];
        for (const s of ss) out.push(await s.all()); // RETURNING 없는 DML도 all()로 실행
        raw.exec('COMMIT');
        return out;
      } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
  };
}
function r2(opaque = false): R2Like & { m: Map<string, { body: Uint8Array; uploaded: Date }>; deletes: number; now: number } {
  const m = new Map<string, { body: Uint8Array; uploaded: Date }>();
  const o = {
    m, deletes: 0, now: 0,
    async put(k: string, body: Uint8Array) { m.set(k, { body, uploaded: new Date(o.now) }); },
    async get(k: string) { const v = m.get(k); return v ? { arrayBuffer: async () => v.body.slice().buffer as ArrayBuffer } : null; },
    async delete(k: string | string[]) { o.deletes++; for (const x of [k].flat()) m.delete(x); },
    async list({ limit = 1000, cursor, startAfter }: { limit?: number; cursor?: string; startAfter?: string }) {
      // startAfter는 키 기준(R2 문서 보장). opaque=true면 cursor를 오프셋 토큰으로 흉내(511 (b) 최악 가정).
      const all = [...m.keys()].sort();
      const off = opaque && cursor !== undefined ? Number(cursor) : 0;
      const rest = all.filter((k) => (startAfter === undefined || k > startAfter) && (opaque || cursor === undefined || k > cursor)).slice(off);
      const objs = rest.slice(0, limit).map((key) => ({ key, uploaded: m.get(key)!.uploaded }));
      const truncated = rest.length > objs.length;
      return { objects: objs, truncated, cursor: truncated ? (opaque ? String(off + objs.length) : objs[objs.length - 1].key) : undefined };
    },
  };
  return o;
}
const NOW = Date.UTC(2027, 0, 10, 3);
const user = async (db: D1Like, id: string) => { await db.prepare('INSERT INTO users (id, email_hmac, created_at) VALUES (?, ?, 0)').bind(id, `e-${id}`).run(); };

describe('0029 migrations', () => {
  it('0001_init.sql === phase1 D1_SCHEMA', () => {
    const body = readFileSync('migrations/0001_init.sql', 'utf8').split('\n').filter((l) => !l.startsWith('--')).join('\n').trim();
    expect(body).toBe(D1_SCHEMA);
  });
  it('FK ON: users 삭제 시 docs·sessions CASCADE (495 스모크)', async () => {
    const db = d1(); await user(db, 'u1');
    await db.prepare("INSERT INTO sessions VALUES ('s', 'u1', 9)").run();
    await db.prepare("INSERT INTO docs VALUES ('d', 'u1', 1, 'k', 1, 0)").run();
    await db.prepare("DELETE FROM users WHERE id = 'u1'").run();
    expect(db.raw.prepare('SELECT (SELECT COUNT(*) FROM docs) + (SELECT COUNT(*) FROM sessions) AS n').get()).toEqual({ n: 0 });
  });
});

describe('0029 createD1Store', () => {
  it('rateHit 증가 · takeMagicToken 1회용 · upsertUser 멱등', async () => {
    const db = d1(), s = createD1Store(db);
    expect([await s.rateHit('k', 0), await s.rateHit('k', 0), await s.rateHit('k', 1)]).toEqual([1, 2, 1]);
    await s.putMagicToken('t', 'e', 5);
    expect(await s.takeMagicToken('t')).toEqual({ emailHmac: 'e', expiresAt: 5 });
    expect(await s.takeMagicToken('t')).toBeNull();
    expect(await s.upsertUser('e', 'id1', 0)).toBe('id1');
    expect(await s.upsertUser('e', 'id2', 0)).toBe('id1');
  });
  it('putDocMeta 조건부: INSERT 중복 false · UPDATE ver 불일치 false · deleteDoc RETURNING', async () => {
    const db = d1(), s = createD1Store(db); await user(db, 'u');
    expect(await s.putDocMeta('u', 'a', null, 1, 'k1', 3, 1)).toBe(true);
    expect(await s.putDocMeta('u', 'a', null, 1, 'k1b', 3, 1)).toBe(false);
    expect(await s.putDocMeta('u', 'a', 0, 2, 'k2', 3, 2)).toBe(false);
    expect(await s.putDocMeta('u', 'a', 1, 2, 'k2', 4, 2)).toBe(true);
    expect(await s.getDocMeta('u', 'a')).toEqual({ ver: 2, blobKey: 'k2' });
    expect(await s.listDocs('u')).toEqual([{ id: 'a', ver: 2, bytes: 4, updatedAt: 2 }]);
    expect(await s.deleteDoc('u', 'a')).toEqual({ ver: 2, blobKey: 'k2' });
    expect(await s.deleteDoc('u', 'a')).toBeNull();
  });
  it('492 6항: maxDocs 조건부 INSERT, 한도에서 신규 false (기존 UPDATE는 허용)', async () => {
    const db = d1(), s = createD1Store(db, { maxDocs: 2 }); await user(db, 'u'); await user(db, 'v');
    expect(await s.putDocMeta('u', 'a', null, 1, 'ka', 1, 0)).toBe(true);
    expect(await s.putDocMeta('u', 'b', null, 1, 'kb', 1, 0)).toBe(true);
    expect(await s.putDocMeta('u', 'c', null, 1, 'kc', 1, 0)).toBe(false);
    expect(await s.countDocs('u')).toBe(2);
    expect(await s.putDocMeta('u', 'a', 1, 2, 'ka2', 1, 0)).toBe(true);
    expect(await s.putDocMeta('v', 'c', null, 1, 'kvc', 1, 0)).toBe(true); // 다른 계정 무관
  });
  it('deleteUser: 문서 목록 반환 + CASCADE', async () => {
    const db = d1(), s = createD1Store(db); await user(db, 'u');
    await s.putDocMeta('u', 'a', null, 1, 'ka', 1, 0); await s.putSession('sid', 'u', 9);
    expect(await s.deleteUser('u')).toEqual([{ id: 'a', blobKey: 'ka' }]);
    expect(await s.countDocs('u')).toBe(0);
    expect(await s.getSession('sid')).toBeNull();
  });
});

describe('0029 maxDocs 경쟁 (handler + 실 SQL)', () => {
  it('한도-1에서 동시 신규 PUT 2건 → 201 하나, 나머지 409/429, 총 maxDocs, 진 쪽 blob 회수', async () => {
    const db = d1(), base = createD1Store(db), bucket = r2();
    // 두 요청이 모두 countDocs(=maxDocs-1)를 읽은 뒤에야 진행하도록 장벽을 둬 TOCTOU 창을 강제로 연다.
    let arrived = 0, open!: () => void; const gate = new Promise<void>((r) => { open = r; });
    const store = { ...base, async countDocs(u: string) { const n = await base.countDocs(u); if (++arrived === 2) open(); await gate; return n; } };
    bucket.now = NOW;
    const blobs = createR2Blobs(bucket);
    const sid = 'S'.repeat(43);
    const h = createSyncHandler({ store, blobs, mailer: { async sendMagicLink() {} }, secret: 'x'.repeat(32), origin: 'https://repaginate.app', now: () => NOW });
    const { hmacHex } = await import('../../src/server/sync/phase1');
    await user(db, 'u'); await store.putSession(await hmacHex('x'.repeat(32), `sid:${sid}`), 'u', NOW + 1e9);
    for (let i = 0; i < LIMITS.maxDocs - 1; i++) await base.putDocMeta('u', `pre${String(i).padStart(13, '0')}`, null, 1, `k${i}`, 1, 0);
    const put = (id: string) => h(new Request(`https://repaginate.app/api/docs/${id}`, { method: 'PUT', headers: { Origin: 'https://repaginate.app', Cookie: `rp_sid=${sid}` }, body: new Uint8Array([1, 2]) }));
    const rs = await Promise.all([put('raceAAAAAAAAAAAA'), put('raceBBBBBBBBBBBB')]);
    const st = rs.map((r) => r.status).sort();
    expect(st[0]).toBe(201);
    expect([409, 429]).toContain(st[1]);
    expect(arrived).toBe(2);
    expect(await base.countDocs('u')).toBe(LIMITS.maxDocs);
    expect([...bucket.m.keys()].length).toBe(1); // 진 쪽 nonce blob은 dropBlob로 회수
  });
});

describe('0029 usage · Class A', () => {
  it('storedBytes = SUM(bytes), monthClassA = usage_month, 60초 캐시(성공값만)', async () => {
    const db = d1(); await user(db, 'u');
    await db.prepare("INSERT INTO docs VALUES ('a','u',1,'k',100,0), ('b','u',1,'k2',23,0)").run();
    await bumpClassA(db, NOW); await bumpClassA(db, NOW, 2);
    const u = createD1Usage(db);
    expect(await u.totals(NOW)).toEqual({ storedBytes: 123, monthClassA: 3 });
    await bumpClassA(db, NOW);
    expect((await u.totals(NOW + 59_000)).monthClassA).toBe(3);
    expect((await u.totals(NOW + 60_000)).monthClassA).toBe(4);
    expect(monthKey(NOW)).toBe('2027-01');
  });
  it('카운터 실패는 put 응답 불변 + warn 1줄', async () => {
    const ws: unknown[] = [];
    const b = createR2Blobs(r2(), { onClassA: async () => { throw new Error('d1'); }, warn: (w) => ws.push(w), now: () => 7 });
    await expect(b.put('k', new Uint8Array([1]))).resolves.toBeUndefined();
    expect(ws).toEqual([{ event: 'class_a_counter_failed', at: 7 }]);
  });
});

describe('0029 runSweep', () => {
  const key = (d: string, n: number) => `u/${d}/1-${String(n).padStart(16, 'n')}`;
  it('liveKey·TTL 미만·형식 불일치 보존, 만료 rate/token/session 삭제', async () => {
    const db = d1(), b = r2(); await user(db, 'u');
    b.now = NOW - 25 * 3_600_000; await b.put(key('live', 1), new Uint8Array()); await b.put(key('dead', 2), new Uint8Array()); await b.put('weird', new Uint8Array());
    b.now = NOW - 3_600_000; await b.put(key('fresh', 3), new Uint8Array());
    await db.prepare('INSERT INTO docs VALUES (?, ?, 1, ?, 1, 0)').bind('live', 'u', key('live', 1)).run();
    await db.prepare('INSERT INTO rate VALUES (?, ?, 1), (?, ?, 1)').bind('old', NOW - 3 * 3_600_000, 'cur', NOW - 3_600_000).run();
    await db.prepare('INSERT INTO magic_tokens VALUES (?, ?, ?), (?, ?, ?)').bind('t1', 'e', NOW - 1, 't2', 'e', NOW + 1).run();
    await db.prepare('INSERT INTO sessions VALUES (?, ?, ?), (?, ?, ?)').bind('s1', 'u', NOW - 1, 's2', 'u', NOW + 1).run();
    const log = await runSweep(db, b, NOW);
    expect(log).toEqual({ event: 'sweep', at: NOW, sweptCount: 1, scanned: 4, remaining: false });
    expect([...b.m.keys()].sort()).toEqual([key('fresh', 3), key('live', 1), 'weird'].sort());
    expect(db.raw.prepare('SELECT (SELECT COUNT(*) FROM rate) r, (SELECT COUNT(*) FROM magic_tokens) t, (SELECT COUNT(*) FROM sessions) s').get()).toEqual({ r: 1, t: 1, s: 1 });
  });
  it('503 §4: orphan 60건 → 25·25·10 멱등 이월, delete 호출 ≤ batch', async () => {
    const db = d1(), b = r2(); b.now = NOW - 48 * 3_600_000;
    for (let i = 0; i < 60; i++) await b.put(key('d', i), new Uint8Array());
    const runs = [];
    for (let i = 0; i < 3; i++) { const before = b.deletes; runs.push(await runSweep(db, b, NOW)); expect(b.deletes - before).toBeLessThanOrEqual(25); }
    expect(runs.map((r) => [r.sweptCount, r.remaining])).toEqual([[25, true], [25, true], [10, false]]);
    expect(b.m.size).toBe(0);
  });
  it('여러 페이지: 커서 전진 후 끝에서 처음으로', async () => {
    const db = d1(), b = r2(); b.now = NOW - 48 * 3_600_000;
    for (let i = 0; i < 5; i++) await b.put(key('p', i), new Uint8Array());
    const a = await runSweep(db, b, NOW, { listLimit: 3 });
    expect([a.sweptCount, a.remaining]).toEqual([3, true]);
    const c = await runSweep(db, b, NOW, { listLimit: 3 });
    expect([c.sweptCount, c.remaining]).toEqual([2, false]);
    expect(db.raw.prepare('SELECT r2_cursor FROM sweep_state').get()).toEqual({ r2_cursor: null });
  });
  it('LOW-511-1: 불투명 cursor여도 startAfter 재개라 한 바퀴 안에 전부 회수(건너뜀 0)', async () => {
    const db = d1(), b = r2(true); b.now = NOW - 48 * 3_600_000;
    const k0 = (n: number) => `u/o/1-${String(n).padStart(16, '0')}`;
    for (let i = 0; i < 60; i++) await b.put(k0(i), new Uint8Array());
    const runs = [];
    for (let i = 0; i < 2; i++) runs.push(await runSweep(db, b, NOW, { listLimit: 20 }));
    // 오프셋 cursor였다면 2회차가 20~39를 건너뛰고 40~59를 지움(511 (b) 재현). startAfter면 순서대로 0~39.
    expect([...b.m.keys()].sort()).toEqual(Array.from({ length: 20 }, (_, i) => k0(40 + i)));
    runs.push(await runSweep(db, b, NOW, { listLimit: 20 }));
    expect(runs.map((r) => r.sweptCount)).toEqual([20, 20, 20]);
    expect(b.m.size).toBe(0);
    expect(db.raw.prepare('SELECT r2_cursor FROM sweep_state').get()).toEqual({ r2_cursor: null });
  });
  it('LOW-511-1: 상한에 걸린 페이지는 마지막으로 살펴본 키 다음부터, live/fresh는 재검사 0', async () => {
    const db = d1(), b = r2(true); await user(db, 'u');
    const k0 = (n: number) => `u/a/1-${String(n).padStart(16, '0')}`; // 사전순 = 숫자순
    b.now = NOW - 1000; await b.put(k0(0), new Uint8Array()); // fresh, 맨 앞
    b.now = NOW - 48 * 3_600_000; for (let i = 1; i <= 30; i++) await b.put(k0(i), new Uint8Array());
    const a = await runSweep(db, b, NOW);
    expect([a.sweptCount, a.remaining]).toEqual([25, true]);
    expect(db.raw.prepare('SELECT r2_cursor FROM sweep_state').get()).toEqual({ r2_cursor: k0(25) });
    const c = await runSweep(db, b, NOW);
    expect([c.sweptCount, c.scanned, c.remaining]).toEqual([5, 5, false]);
    expect([...b.m.keys()]).toEqual([k0(0)]);
  });
  it('worker: fetch 404, scheduled는 waitUntil로 sweep 1회', async () => {
    expect((await worker.fetch()).status).toBe(404);
    const db = d1(), b = r2(); const ps: Promise<unknown>[] = [];
    const warn = console.warn; const logs: string[] = []; console.warn = (s: string) => logs.push(s);
    try { await worker.scheduled({}, { SYNC_DB: db, SYNC_BLOBS: b }, { waitUntil: (p) => ps.push(p) }); await Promise.all(ps); } finally { console.warn = warn; }
    expect(ps.length).toBe(1);
    expect(JSON.parse(logs[0]).event).toBe('sweep');
  });
});
