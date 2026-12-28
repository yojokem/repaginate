import { describe, expect, it } from 'vitest';
import { CLEAR_COOKIE, D1_SCHEMA, LIMITS, ROUTES, hmacHex, judgePut, judgeRate, matchRoute, normalizeEmail, sessionCookie } from '../../src/server/sync/phase1';

const ID = 'abcdEFGH12345678';
const SECRET = 'x'.repeat(32);

describe('phase1 server skeleton', () => {
  it('matches routes and rejects bad ids/methods', () => {
    expect(matchRoute('PUT', `/api/docs/${ID}`)).toEqual({ id: 'docs.put', params: { id: ID } });
    expect(matchRoute('GET', '/api/docs')?.id).toBe('docs.list');
    expect(matchRoute('GET', '/api/docs/../x')).toBeNull();
    expect(matchRoute('GET', '/api/docs/short')).toBeNull();
    expect(matchRoute('PATCH', `/api/docs/${ID}`)).toBeNull();
    expect(ROUTES.filter((r) => !r.auth).map((r) => r.id)).toEqual(['auth.request', 'auth.verify']);
  });
  it('schema stores hashes only, no body column', () => {
    expect(D1_SCHEMA).toMatch(/email_hmac/);
    expect(D1_SCHEMA).not.toMatch(/\bemail TEXT|\bbody\b|\bcontent\b|\btoken TEXT/i);
  });
  it('hmacHex is deterministic, hides input, needs long secret', async () => {
    const a = await hmacHex(SECRET, 'a@b.co');
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await hmacHex(SECRET, 'a@b.co')).toBe(a);
    expect(a).not.toContain('a@b.co');
    await expect(hmacHex('short', 'x')).rejects.toThrow();
  });
  it('normalizes email', () => {
    expect(normalizeEmail('  A@B.Co ')).toBe('a@b.co');
    expect(normalizeEmail('nope')).toBeNull();
  });
  it('cookie is HttpOnly Secure 30d, clear is Max-Age=0', () => {
    expect(sessionCookie('s')).toMatch(/HttpOnly; Secure; SameSite=Lax; Max-Age=2592000$/);
    expect(CLEAR_COOKIE).toMatch(/Max-Age=0$/);
  });
  it('judgePut: 413/429/428/409/201/200', () => {
    const base = { bytes: 10, docCount: 0, exists: false, currentVer: null, ifMatch: null };
    expect(judgePut({ ...base, bytes: LIMITS.maxDocBytes + 1 }).status).toBe(413);
    expect(judgePut({ ...base, bytes: 0 }).status).toBe(413);
    expect(judgePut({ ...base, docCount: LIMITS.maxDocs }).status).toBe(429);
    expect(judgePut(base)).toEqual({ status: 201, nextVer: 1 });
    const ex = { ...base, exists: true, currentVer: 3, docCount: LIMITS.maxDocs };
    expect(judgePut(ex).status).toBe(428);
    expect(judgePut({ ...ex, ifMatch: '2' }).status).toBe(409);
    expect(judgePut({ ...ex, ifMatch: '3' })).toEqual({ status: 200, nextVer: 4 });
  });
  it('rate limit', () => {
    expect(judgeRate(4)).toBe('ok');
    expect(judgeRate(5)).toBe(429);
  });
});
