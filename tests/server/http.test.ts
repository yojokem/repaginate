import { describe, expect, it } from 'vitest';
import { LIMITS } from '../../src/server/sync/phase1';
import { GLOBAL, ORPHAN_TTL_MS, RATE, overGlobal, type SyncDeps, type SyncWarn, SID_RE, checkOrigin, createSyncHandler, isSweepableOrphan, newSid, parseIfMatch, type BlobStore, type SyncStore } from '../../src/server/sync/http';

const ORIGIN = 'https://repaginate.app';
const ID = 'abcdEFGH12345678';

function memStore(): SyncStore & { tokens: Map<string, unknown>; sessions: Map<string, unknown> } {
  const rate = new Map<string, number>(), tokens = new Map<string, { emailHmac: string; expiresAt: number }>();
  const users = new Map<string, string>(), sessions = new Map<string, { userId: string; expiresAt: number }>();
  const docs = new Map<string, { id: string; ver: number; blobKey: string; bytes: number; updatedAt: number }>();
  return {
    tokens, sessions,
    async rateHit(k, w) { const c = (rate.get(`${k}|${w}`) ?? 0) + 1; rate.set(`${k}|${w}`, c); return c; },
    async putMagicToken(t, e, x) { tokens.set(t, { emailHmac: e, expiresAt: x }); },
    async takeMagicToken(t) { const v = tokens.get(t) ?? null; tokens.delete(t); return v; },
    async upsertUser(e, id) { if (!users.has(e)) users.set(e, id); return users.get(e)!; },
    async putSession(s, u, x) { sessions.set(s, { userId: u, expiresAt: x }); },
    async getSession(s) { return sessions.get(s) ?? null; },
    async deleteSession(s) { sessions.delete(s); },
    async listDocs(u) { return [...docs.entries()].filter(([k]) => k.startsWith(`${u}/`)).map(([, { id, ver, bytes, updatedAt }]) => ({ id, ver, bytes, updatedAt })); },
    async getDocMeta(u, id) { const v = docs.get(`${u}/${id}`); return v ? { ver: v.ver, blobKey: v.blobKey } : null; },
    async countDocs(u) { return [...docs.keys()].filter((k) => k.startsWith(`${u}/`)).length; },
    async putDocMeta(u, id, expect, ver, blobKey, bytes, now) {
      const cur = docs.get(`${u}/${id}`);
      if (expect === null ? cur !== undefined : cur?.ver !== expect) return false; // 동기 비교 = 원자적
      docs.set(`${u}/${id}`, { id, ver, blobKey, bytes, updatedAt: now });
      return true;
    },
    async deleteDoc(u, id) { const v = docs.get(`${u}/${id}`); docs.delete(`${u}/${id}`); return v ? { ver: v.ver, blobKey: v.blobKey } : null; },
    async deleteUser(u) { const out: Array<{ id: string; blobKey: string }> = []; for (const [k, v] of docs) if (k.startsWith(`${u}/`)) { out.push({ id: v.id, blobKey: v.blobKey }); docs.delete(k); } for (const [k, v] of sessions) if (v.userId === u) sessions.delete(k); return out; },
  };
}
function memBlobs(): BlobStore & { m: Map<string, Uint8Array> } {
  const m = new Map<string, Uint8Array>();
  return { m, async put(k, b) { m.set(k, b); }, async get(k) { return m.get(k) ?? null; }, async delete(k) { m.delete(k); } };
}

function setup(extra: Partial<SyncDeps> = {}) {
  const store = memStore(), blobs = memBlobs(), sent: string[] = [], orphans: string[] = [];
  let t = 1_000_000;
  const h = createSyncHandler({ store, blobs, mailer: { async sendMagicLink(_e, tok) { sent.push(tok); } }, secret: 'x'.repeat(32), origin: ORIGIN, now: () => t, onOrphan: (k) => orphans.push(k), warn: () => {}, ...extra });
  const call = (method: string, path: string, o: { body?: BodyInit; headers?: Record<string, string>; duplex?: boolean } = {}) =>
    h(new Request(`${ORIGIN}${path}`, { method, body: o.body, headers: { Origin: ORIGIN, ...(o.headers ?? {}) }, ...(o.duplex ? { duplex: 'half' } : {}) } as RequestInit));
  const jsonPost = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    call('POST', path, { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...headers } });
  async function login(cookie = '', email = 'A@b.co'): Promise<string> {
    await jsonPost('/api/auth/request', { email });
    const res = await jsonPost('/api/auth/verify', { token: sent.at(-1) }, cookie ? { Cookie: cookie } : {});
    expect(res.status).toBe(204);
    return /rp_sid=([^;]+)/.exec(res.headers.get('Set-Cookie') ?? '')![1];
  }
  return { store, blobs, sent, orphans, call, jsonPost, login, tick: (ms: number) => { t += ms; } };
}

describe('phase1 http (0012)', () => {
  it('MED-348-6: origin / sec-fetch-site / json content type', async () => {
    const mk = (h: Record<string, string>) => new Request(`${ORIGIN}/api/auth/request`, { method: 'POST', headers: h });
    expect(checkOrigin(mk({ Origin: ORIGIN }), ORIGIN)).toBe(true);
    expect(checkOrigin(mk({ Origin: 'https://evil.example' }), ORIGIN)).toBe(false);
    expect(checkOrigin(mk({ 'Sec-Fetch-Site': 'same-origin' }), ORIGIN)).toBe(true);
    expect(checkOrigin(mk({ 'Sec-Fetch-Site': 'cross-site' }), ORIGIN)).toBe(false);
    expect(checkOrigin(mk({}), ORIGIN)).toBe(false);
    const s = setup();
    expect((await s.call('POST', '/api/auth/request', { body: 'email=a@b.co', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })).status).toBe(415);
    expect((await s.call('POST', '/api/auth/request', { body: '{}', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' } })).status).toBe(403);
  });
  it('MED-348-7: If-Match quoted / weak / bare / bad', () => {
    expect(parseIfMatch('"3"')).toBe('3');
    expect(parseIfMatch('W/"3"')).toBe('3');
    expect(parseIfMatch('3')).toBe('3');
    expect(parseIfMatch(null)).toBeNull();
    expect(parseIfMatch('"x"')).toBe('bad');
    expect(parseIfMatch('*')).toBe('bad');
  });
  it('MED-348-8: sid format, CSPRNG, rotation on verify', async () => {
    const a = newSid(), b = newSid();
    expect(a).toMatch(SID_RE); expect(a.length).toBe(43); expect(a).not.toBe(b);
    expect(() => newSid(() => new Uint8Array(4))).toThrow();
    const s = setup();
    const sid1 = await s.login();
    const sid2 = await s.login(`rp_sid=${sid1}`);
    expect(sid2).not.toBe(sid1);
    expect((await s.call('GET', '/api/docs', { headers: { Cookie: `rp_sid=${sid1}` } })).status).toBe(401);
    expect((await s.call('GET', '/api/docs', { headers: { Cookie: `rp_sid=${sid2}` } })).status).toBe(200);
  });
  it('magic token is single use and expires', async () => {
    const s = setup();
    await s.jsonPost('/api/auth/request', { email: 'a@b.co' });
    const tok = s.sent.at(-1);
    expect((await s.jsonPost('/api/auth/verify', { token: tok })).status).toBe(204);
    expect((await s.jsonPost('/api/auth/verify', { token: tok })).status).toBe(401);
    await s.jsonPost('/api/auth/request', { email: 'a@b.co' });
    s.tick(LIMITS.magicLinkTtlMin * 60_000 + 1);
    expect((await s.jsonPost('/api/auth/verify', { token: s.sent.at(-1) })).status).toBe(401);
  });
  it('MED-358-1: email 3/h, IP 5/10min → 429 rate_limited', async () => {
    const s = setup();
    for (let i = 0; i < RATE.authEmail.limit; i++) expect((await s.jsonPost('/api/auth/request', { email: 'a@b.co' })).status).toBe(202);
    const r = await s.jsonPost('/api/auth/request', { email: 'a@b.co' });
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ error: 'rate_limited' });
    const ip = { 'CF-Connecting-IP': '203.0.113.7' };
    for (let i = 0; i < RATE.authIp.limit; i++) expect((await s.jsonPost('/api/auth/request', { email: `u${i}@b.co` }, ip)).status).toBe(202);
    expect((await s.jsonPost('/api/auth/request', { email: 'z@b.co' }, ip)).status).toBe(429);
    s.tick(RATE.authIp.windowMs);
    expect((await s.jsonPost('/api/auth/request', { email: 'y@b.co' }, ip)).status).toBe(202);
  });
  it('MED-358-2: PUT 60/h per account → 429 rate_limited', async () => {
    const s = setup();
    const C = { Cookie: `rp_sid=${await s.login()}` };
    for (let i = 0; i < RATE.put.limit; i++) expect((await s.call('PUT', `/api/docs/doc${String(i).padStart(13, '0')}`, { body: new Uint8Array([1]), headers: C })).status).toBe(201);
    const r = await s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([1]), headers: C });
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ error: 'rate_limited' });
  });
  it('MED-358-3: concurrent PUT with same If-Match → exactly one wins, blob consistent', async () => {
    const s = setup();
    const C = { Cookie: `rp_sid=${await s.login()}` };
    await s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([1]), headers: C });
    const [a, b] = await Promise.all([
      s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([2]), headers: { ...C, 'If-Match': '"1"' } }),
      s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([3]), headers: { ...C, 'If-Match': '"1"' } }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const won = a.status === 200 ? 2 : 3;
    const g = await s.call('GET', `/api/docs/${ID}`, { headers: C });
    expect(new Uint8Array(await g.arrayBuffer())).toEqual(new Uint8Array([won]));
    expect(s.blobs.m.size).toBe(1);
  });
  it('MED-364-1: race where loser writes blob last and meta is decided first → winner kept intact', async () => {
    for (const winnerFirst of [true, false]) {
      const s = setup();
      const C = { Cookie: `rp_sid=${await s.login()}` };
      await s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([1]), headers: C });
      // 두 blob.put이 모두 끝난 뒤에야 첫 putDocMeta가 진행되도록 지연(실 R2/D1 지연 순서 재현)
      let puts = 0, release!: () => void;
      const bothPut = new Promise<void>((res) => { release = res; });
      const origPut = s.blobs.put.bind(s.blobs), origMeta = s.store.putDocMeta.bind(s.store);
      s.blobs.put = async (k, b) => { await origPut(k, b); if (++puts === 2) release(); };
      s.store.putDocMeta = async (...a) => { await bothPut; return origMeta(...a); };
      const mk = (x: number) => s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([x]), headers: { ...C, 'If-Match': '"1"' } });
      const [a, b] = winnerFirst ? await Promise.all([mk(2), mk(3)]) : (await Promise.all([mk(3), mk(2)])).reverse();
      expect([a.status, b.status].sort()).toEqual([200, 409]);
      const won = a.status === 200 ? 2 : 3;
      const g = await s.call('GET', `/api/docs/${ID}`, { headers: C });
      expect(g.status).toBe(200);
      expect(new Uint8Array(await g.arrayBuffer())).toEqual(new Uint8Array([won]));
      expect(s.blobs.m.size).toBe(1);
    }
  });
  it('0023: blob cleanup failure keeps committed response, reports orphan key; meta error reclaims own blob', async () => {
    const s = setup();
    const C = { Cookie: `rp_sid=${await s.login()}` };
    expect((await s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([1]), headers: C })).status).toBe(201);
    const first = [...s.blobs.m.keys()][0];
    const origDel = s.blobs.delete.bind(s.blobs);
    s.blobs.delete = async () => { throw new Error('r2 down'); };
    const r = await s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([2]), headers: { ...C, 'If-Match': '"1"' } });
    expect(r.status).toBe(200); // 이전 blob 삭제 실패가 확정된 기록을 500으로 바꾸지 않음
    expect(s.orphans).toEqual([first]);
    const g = await s.call('GET', `/api/docs/${ID}`, { headers: C });
    expect(new Uint8Array(await g.arrayBuffer())).toEqual(new Uint8Array([2])); // 잔존 blob은 GET에서 무시
    s.blobs.delete = origDel;
    const origMeta = s.store.putDocMeta.bind(s.store);
    s.store.putDocMeta = async () => { throw new Error('d1 down'); };
    const before = s.blobs.m.size;
    await expect(s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([3]), headers: { ...C, 'If-Match': '"2"' } })).rejects.toThrow('d1 down');
    expect(s.blobs.m.size).toBe(before); // 자기 nonce blob 회수
    s.store.putDocMeta = origMeta;
  });
  it('LOW-461-1 (0023b): putDocMeta commits then throws → k kept, 200 new body; re-read fails → k kept, reported', async () => {
    const s = setup();
    const C = { Cookie: `rp_sid=${await s.login()}` };
    expect((await s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([1]), headers: C })).status).toBe(201);
    const origMeta = s.store.putDocMeta.bind(s.store);
    s.store.putDocMeta = async (...a) => { await origMeta(...a); throw new Error('d1 response lost'); };
    const r = await s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([2]), headers: { ...C, 'If-Match': '"1"' } });
    expect(r.status).toBe(200);
    expect(s.blobs.m.size).toBe(1); // 이전 blob만 정리, 새 k 보존
    const g = await s.call('GET', `/api/docs/${ID}`, { headers: C });
    expect(g.status).toBe(200);
    expect(new Uint8Array(await g.arrayBuffer())).toEqual(new Uint8Array([2]));
    const origGet = s.store.getDocMeta.bind(s.store);
    s.store.putDocMeta = async () => { s.store.getDocMeta = async () => { throw new Error('d1 down'); }; throw new Error('d1 down'); };
    const before = s.blobs.m.size;
    await expect(s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([3]), headers: { ...C, 'If-Match': '"2"' } })).rejects.toThrow('d1 down');
    expect(s.blobs.m.size).toBe(before + 1); // 판정 불가 시 지우지 않음
    expect(s.orphans).toHaveLength(1);
    s.store.putDocMeta = origMeta; s.store.getDocMeta = origGet;
  });
  it('0027 (LOW-476-1): throwing onOrphan never changes 200/204 or masks the original error', async () => {
    const s = setup({ onOrphan: () => { throw new Error('sink down'); } });
    const C = { Cookie: `rp_sid=${await s.login()}` };
    expect((await s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([1]), headers: C })).status).toBe(201);
    const origDel = s.blobs.delete.bind(s.blobs);
    s.blobs.delete = async () => { throw new Error('r2 down'); };
    expect((await s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([2]), headers: { ...C, 'If-Match': '"1"' } })).status).toBe(200);
    const origMeta = s.store.putDocMeta.bind(s.store), origGet = s.store.getDocMeta.bind(s.store);
    s.store.putDocMeta = async () => { s.store.getDocMeta = async () => { throw new Error('d1 reread'); }; throw new Error('d1 put'); };
    await expect(s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([3]), headers: { ...C, 'If-Match': '"2"' } })).rejects.toThrow('d1 put');
    s.store.putDocMeta = origMeta; s.store.getDocMeta = origGet;
    expect((await s.call('DELETE', `/api/docs/${ID}`, { headers: C })).status).toBe(204);
    s.blobs.delete = origDel;
  });
  it('LOW-464-1: recorded-after-error branch emits one warn line (userId·key·at only)', async () => {
    const warns: SyncWarn[] = [];
    const s = setup({ warn: (w) => warns.push(w) });
    const C = { Cookie: `rp_sid=${await s.login()}` };
    const origMeta = s.store.putDocMeta.bind(s.store);
    s.store.putDocMeta = async (...a) => { await origMeta(...a); throw new Error('d1 response lost'); };
    expect((await s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([7]), headers: C })).status).toBe(201);
    expect(warns).toHaveLength(1);
    expect(Object.keys(warns[0]).sort()).toEqual(['at', 'blobKey', 'event', 'userId']);
    const w0 = warns[0];
    expect(w0.event).toBe('meta_put_recorded_after_error');
    expect(w0.event === 'meta_put_recorded_after_error' && s.blobs.m.has(w0.blobKey)).toBe(true);
  });
  it('LOW-468-3: a throwing warn sink never changes the response (201 on recorded-after-error, 429 on global_quota)', async () => {
    let totals = { storedBytes: 0, monthClassA: 0 };
    const s = setup({ usage: { async totals() { return totals; } }, warn: () => { throw new Error('log sink down'); } });
    const C = { Cookie: `rp_sid=${await s.login()}` };
    const origMeta = s.store.putDocMeta.bind(s.store);
    s.store.putDocMeta = async (...a) => { await origMeta(...a); throw new Error('d1 response lost'); };
    expect((await s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([7]), headers: C })).status).toBe(201);
    s.store.putDocMeta = origMeta;
    totals = { storedBytes: 0, monthClassA: GLOBAL.monthClassA };
    const r = await s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([8]), headers: { ...C, 'If-Match': '"1"' } });
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ error: 'global_quota' });
  });
  it('LOW-358-4: global kill switch → PUT 429 global_quota, GET/DELETE still work; usage error fails closed', async () => {
    expect(overGlobal({ storedBytes: GLOBAL.storedBytes - 1, monthClassA: 0 }, 1)).toBe(false);
    expect(overGlobal({ storedBytes: GLOBAL.storedBytes, monthClassA: 0 }, 1)).toBe(true);
    expect(overGlobal({ storedBytes: 0, monthClassA: GLOBAL.monthClassA }, 1)).toBe(true);
    let totals = { storedBytes: 0, monthClassA: 0 }, fail = false;
    const warns: SyncWarn[] = [];
    const s = setup({ usage: { async totals() { if (fail) throw new Error('analytics down'); return totals; } }, warn: (w) => warns.push(w) });
    const C = { Cookie: `rp_sid=${await s.login()}` };
    expect((await s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([1]), headers: C })).status).toBe(201);
    totals = { storedBytes: 0, monthClassA: GLOBAL.monthClassA };
    const r = await s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([2]), headers: { ...C, 'If-Match': '"1"' } });
    expect(r.status).toBe(429);
    expect(r.headers.get('Retry-After')).toBe('3600');
    expect(await r.json()).toEqual({ error: 'global_quota' });
    expect(s.blobs.m.size).toBe(1); // 차단 시 blob 쓰기 0
    expect(warns.map((w) => w.event)).toEqual(['global_quota']);
    expect(warns[0]).toMatchObject({ event: 'global_quota', docId: ID });
    expect((await s.call('GET', `/api/docs/${ID}`, { headers: C })).status).toBe(200);
    totals = { storedBytes: 0, monthClassA: 0 }; fail = true;
    expect((await s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([3]), headers: { ...C, 'If-Match': '"1"' } })).status).toBe(429);
    expect((await s.call('DELETE', `/api/docs/${ID}`, { headers: C })).status).toBe(204);
  });
  it('0023: isSweepableOrphan: live key never, young never, bad shape never', () => {
    const k = 'u1/abcdEFGH12345678/2-AAAAAAAAAAAAAAAA';
    expect(isSweepableOrphan(k, null, 0, ORPHAN_TTL_MS)).toBe(true);
    expect(isSweepableOrphan(k, k, 0, ORPHAN_TTL_MS * 9)).toBe(false);
    expect(isSweepableOrphan(k, null, 0, ORPHAN_TTL_MS - 1)).toBe(false);
    expect(isSweepableOrphan('u1/abcdEFGH12345678/2', null, 0, ORPHAN_TTL_MS)).toBe(false);
    expect(isSweepableOrphan('../x/2-AAAAAAAAAAAAAAAA', null, 0, ORPHAN_TTL_MS)).toBe(false);
  });
  it('LOW-371-1 (0023a): GET re-reads meta once when a winning PUT removed the old blob; same key gone → 404', async () => {
    const s = setup();
    const C = { Cookie: `rp_sid=${await s.login()}` };
    await s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([1]), headers: C });
    const origGet = s.store.getDocMeta.bind(s.store);
    let calls = 0;
    s.store.getDocMeta = async (u, id) => {
      const stale = await origGet(u, id);
      if (++calls === 1) { // 첫 조회 직후 경쟁 PUT 승리(이전 blob 삭제)
        s.store.getDocMeta = origGet;
        expect((await s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([2]), headers: { ...C, 'If-Match': '"1"' } })).status).toBe(200);
        s.store.getDocMeta = async (u2, id2) => { calls++; return origGet(u2, id2); };
      }
      return stale;
    };
    const g = await s.call('GET', `/api/docs/${ID}`, { headers: C });
    expect(g.status).toBe(200);
    expect(g.headers.get('ETag')).toBe('"2"');
    expect(new Uint8Array(await g.arrayBuffer())).toEqual(new Uint8Array([2]));
    s.store.getDocMeta = origGet;
    s.blobs.m.clear(); // 같은 키 blob 유실 → 루프 없이 404
    let n = 0;
    s.store.getDocMeta = async (u, id) => { n++; return origGet(u, id); };
    expect((await s.call('GET', `/api/docs/${ID}`, { headers: C })).status).toBe(404);
    expect(n).toBe(2);
  });
  it('LOW-358-2: no Content-Length, over limit → 413 while streaming', async () => {
    const s = setup();
    const C = { Cookie: `rp_sid=${await s.login()}` };
    const chunk = new Uint8Array(32 * 1024);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({ pull(c) { if (sent > LIMITS.maxDocBytes * 4) { c.close(); return; } sent += chunk.byteLength; c.enqueue(chunk); } });
    const r = await s.call('PUT', `/api/docs/${ID}`, { body, headers: C, duplex: true });
    expect(r.status).toBe(413);
    expect(sent).toBeLessThanOrEqual(LIMITS.maxDocBytes + 2 * chunk.byteLength);
    expect(s.blobs.m.size).toBe(0);
  });
  it('LOW-358-3 / SG-9: other account session → 404 on GET/PUT/DELETE', async () => {
    const s = setup();
    const A = { Cookie: `rp_sid=${await s.login('', 'a@b.co')}` };
    const B = { Cookie: `rp_sid=${await s.login('', 'b@b.co')}` };
    await s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([7]), headers: A });
    expect((await s.call('GET', `/api/docs/${ID}`, { headers: B })).status).toBe(404);
    expect((await s.call('DELETE', `/api/docs/${ID}`, { headers: B })).status).toBe(404);
    expect((await s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([8]), headers: { ...B, 'If-Match': '"1"' } })).status).toBe(409);
    const g = await s.call('GET', `/api/docs/${ID}`, { headers: A });
    expect(new Uint8Array(await g.arrayBuffer())).toEqual(new Uint8Array([7]));
    expect((await s.call('GET', '/api/docs', { headers: B }).then((r) => r.json())).docs).toEqual([]);
  });
  it('docs put/get/409/428/413/429 doc_quota/delete, real byte count', async () => {
    const s = setup();
    const C = { Cookie: `rp_sid=${await s.login()}` };
    const put = (body: BodyInit, h: Record<string, string> = {}) => s.call('PUT', `/api/docs/${ID}`, { body, headers: { ...C, ...h } });
    const r1 = await put(new Uint8Array([1, 2, 3]));
    expect(r1.status).toBe(201); expect(r1.headers.get('ETag')).toBe('"1"');
    expect((await put(new Uint8Array([4]))).status).toBe(428);
    expect((await put(new Uint8Array([4]), { 'If-Match': '"9"' })).status).toBe(409);
    expect((await put(new Uint8Array([4, 5]), { 'If-Match': 'W/"1"' })).status).toBe(200);
    const g = await s.call('GET', `/api/docs/${ID}`, { headers: C });
    expect(g.headers.get('ETag')).toBe('"2"');
    expect(new Uint8Array(await g.arrayBuffer())).toEqual(new Uint8Array([4, 5]));
    expect((await s.call('GET', '/api/docs', { headers: C }).then((r) => r.json())).docs[0].bytes).toBe(2);
    expect((await put(new Uint8Array(LIMITS.maxDocBytes + 1), { 'If-Match': '"2"' })).status).toBe(413);
    expect((await s.call('DELETE', `/api/docs/${ID}`, { headers: C })).status).toBe(204);
    expect(s.blobs.m.size).toBe(0);
    for (let i = 0; i < LIMITS.maxDocs; i++) await s.store.putDocMeta((await s.store.getSession([...s.store.sessions.keys()][0]))!.userId, `doc${String(i).padStart(13, '0')}`, null, 1, `k${i}`, 1, 0);
    const q = await put(new Uint8Array([1]));
    expect(q.status).toBe(429);
    expect(await q.json()).toEqual({ error: 'doc_quota' });
  });
  it('unauthenticated, logout, account delete', async () => {
    const s = setup();
    expect((await s.call('GET', '/api/docs')).status).toBe(401);
    const C = { Cookie: `rp_sid=${await s.login()}` };
    await s.call('PUT', `/api/docs/${ID}`, { body: new Uint8Array([1]), headers: C });
    expect((await s.call('DELETE', '/api/account', { headers: C })).status).toBe(204);
    expect(s.blobs.m.size).toBe(0);
    expect((await s.call('GET', '/api/docs', { headers: C })).status).toBe(401);
    const C2 = { Cookie: `rp_sid=${await s.login()}` };
    expect((await s.call('POST', '/api/auth/logout', { headers: C2 })).status).toBe(204);
    expect((await s.call('GET', '/api/docs', { headers: C2 })).status).toBe(401);
  });
});
