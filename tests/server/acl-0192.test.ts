import { describe, it, expect, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import {
  ACL_SCHEMA, CONSUME_CODE_SQL, CODE_ALPHABET, DENY, UNIFORM_DENY_BODY, SHARE_VIEW_HEADERS,
  authorize, newAccessCode, newLinkToken, normalizeAccessCode, rejectSecretQuery, shareCookie,
  shareHash, validateCodeSpec, judgeExchangeRate, nextPairLock, freshPairLock, exchangeLockKey, ACL_ROUTES, SHARE_COOKIE_PATH,
  type Action, type DocumentAcl, type Session, type ShareCodeState,
} from '../../src/server/acl/acl';

// 0192 축12 ACL 계약 시험 (1269 §5 · 1272 T-n 대응). 껍데기: 배선 0.
const NOW = 1_800_000_000_000;
const ACL: DocumentAcl = {
  docId: 'doc_A', ownerAccountId: 'u_owner', visibility: 'users', updatedAt: NOW,
  entries: [
    { entryId: 'e1', subjectType: 'account', subjectId: 'u_view', permission: 'view' },
    { entryId: 'e2', subjectType: 'account', subjectId: 'u_comment', permission: 'comment' },
    { entryId: 'e3', subjectType: 'group', subjectId: 'g_edit', permission: 'edit' },
    { entryId: 'e4', subjectType: 'account', subjectId: 'u_old', permission: 'edit', expiresAt: NOW - 1 },
    { entryId: 'e5', subjectType: 'code', subjectId: 'c1', permission: 'comment' },
  ],
};
const acc = (id: string): Session => ({ kind: 'account', accountId: id });
const ACTIONS: Action[] = ['view', 'comment', 'edit', 'share', 'delete'];
const az = (session: Session, action: Action, extra: Partial<Parameters<typeof authorize>[0]> = {}) =>
  authorize({ session, docId: 'doc_A', action, acl: ACL, now: NOW, ...extra }).allow;

describe('0192 축12 ACL 계약', () => {
  it('T-13 역할 4 × action 5 = 20칸 전수', () => {
    const table: Record<string, boolean[]> = {
      owner: [true, true, true, true, true],
      view: [true, false, false, false, false],
      comment: [true, true, false, false, false],
      edit: [true, true, true, false, false],
    };
    const sess: Record<string, [Session, readonly string[]]> = {
      owner: [acc('u_owner'), []], view: [acc('u_view'), []], comment: [acc('u_comment'), []], edit: [acc('u_member'), ['g_edit']],
    };
    for (const [role, row] of Object.entries(table)) {
      ACTIONS.forEach((a, k) => expect(az(sess[role][0], a, { memberGroupIds: sess[role][1] }), `${role}/${a}`).toBe(row[k]));
    }
  });

  it('T-14 거부는 전부 같은 404 · 비공개 스위치 · 만료 항목 · 그룹 제거 즉시 반영 · 게스트 0', () => {
    expect(authorize({ session: acc('u_view'), docId: 'doc_A', action: 'share', acl: ACL, now: NOW })).toEqual(DENY);
    expect(authorize({ session: acc('u_x'), docId: 'doc_A', action: 'view', acl: null, now: NOW })).toEqual(DENY);
    expect(authorize({ session: acc('u_view'), docId: 'doc_B', action: 'view', acl: ACL, now: NOW })).toEqual(DENY);
    expect(az(acc('u_view'), 'view', { acl: { ...ACL, visibility: 'private' } })).toBe(false);
    expect(az(acc('u_owner'), 'delete', { acl: { ...ACL, visibility: 'private' } })).toBe(true);
    expect(az(acc('u_old'), 'view')).toBe(false);
    expect(az(acc('u_member'), 'edit', { memberGroupIds: [] })).toBe(false);
    expect(az({ kind: 'guest' }, 'view')).toBe(false);
  });

  it('공유 세션: 코드 권한과 항목 권한 중 낮은 쪽 · 회수·만료 즉시 거부 · 소유자 동작 불가', () => {
    const code: ShareCodeState = { codeId: 'c1', docId: 'doc_A', permission: 'edit', expiresAt: NOW + 1000, maxUses: 5, usedCount: 5, mode: 'code-entry' };
    const s: Session = { kind: 'share', codeId: 'c1', docId: 'doc_A' };
    expect(az(s, 'comment', { code })).toBe(true);
    expect(az(s, 'edit', { code })).toBe(false); // 항목이 comment
    expect(az(s, 'share', { code })).toBe(false);
    expect(az(s, 'view', { code: { ...code, revokedAt: NOW - 1 } })).toBe(false);
    expect(az(s, 'view', { code: { ...code, expiresAt: NOW } })).toBe(false);
    expect(az(s, 'view', { code: { ...code, codeId: 'c2' } })).toBe(false);
    expect(az(s, 'view', { code: null })).toBe(false);
  });

  it('B-1 생성: 링크 토큰 22자(128비트) · 접속 코드 10자 Crockford · 정규화', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const t = newLinkToken(); const c = newAccessCode();
      expect(t).toMatch(/^[A-Za-z0-9_-]{22}$/);
      expect([...c].every((ch) => CODE_ALPHABET.includes(ch)) && c.length === 10).toBe(true);
      seen.add(c);
    }
    expect(seen.size).toBe(500);
    expect(CODE_ALPHABET).not.toMatch(/[ILOU]/);
    expect(normalizeAccessCode('abcd-efg')).toBeNull();
    expect(normalizeAccessCode('abcd-efgh-oi')).toBe('ABCDEFGH01');
    expect(normalizeAccessCode('<script>')).toBeNull();
  });

  it('B-1 저장: HMAC 해시(share: 접두사), 평문 0', async () => {
    const h = await shareHash('s'.repeat(32), 'code', 'ABCDEFGH01');
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).not.toContain('ABCDEFGH01');
    expect(h).not.toBe(await shareHash('s'.repeat(32), 'link', 'ABCDEFGH01'));
  });

  it('T-1 원자적 차감: max 5에 20회 → 성공 정확히 5 · 회수·만료 뒤 0', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE users (id TEXT PRIMARY KEY);');
    db.exec(ACL_SCHEMA);
    db.exec("INSERT INTO users VALUES ('u_owner'); INSERT INTO doc_acl VALUES ('doc_A','u_owner','code',0);");
    db.exec(`INSERT INTO share_codes (code_id,doc_id,code_hash,mode,permission,expires_at,max_uses) VALUES ('c1','doc_A','h1','code-entry','view',${NOW + 1000},5)`);
    const st = db.prepare(CONSUME_CODE_SQL);
    let ok = 0;
    for (let i = 0; i < 20; i++) if (st.all('h1', NOW).length) ok++;
    expect(ok).toBe(5);
    db.exec(`INSERT INTO share_codes (code_id,doc_id,code_hash,mode,permission,expires_at,max_uses,revoked_at) VALUES ('c2','doc_A','h2','code-entry','view',${NOW + 1000},null,1)`);
    expect(st.all('h2', NOW).length).toBe(0);
    expect(st.all('h1', NOW + 2000).length).toBe(0);
  });

  it('T-10 감사 로그 append-only', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE users (id TEXT PRIMARY KEY);');
    db.exec(ACL_SCHEMA);
    db.exec("INSERT INTO share_audit VALUES ('ev1','doc_A','a1b2c3d4e5f6','code.exchange','fail',1)");
    expect(() => db.exec("UPDATE share_audit SET result='ok'")).toThrow(/append-only/);
    expect(() => db.exec('DELETE FROM share_audit')).toThrow(/append-only/);
  });

  it('1272 §0-3 코드 편집 권한 제한 · 기본값 보기', () => {
    expect(validateCodeSpec({ ttlMs: 86_400_000, maxUses: 5, permission: 'view' })).toBe('ok');
    expect(validateCodeSpec({ ttlMs: 86_400_000, maxUses: 5, permission: 'edit' })).toBe('ok');
    expect(validateCodeSpec({ ttlMs: 7 * 86_400_000, maxUses: 5, permission: 'edit' })).toBe('edit-limit');
    expect(validateCodeSpec({ ttlMs: 3_600_000, maxUses: null, permission: 'edit' })).toBe('edit-limit');
    expect(validateCodeSpec({ ttlMs: 10, maxUses: 5, permission: 'view' })).toBe('bad-ttl');
    expect(validateCodeSpec({ ttlMs: 3_600_000, maxUses: 0, permission: 'view' })).toBe('bad-uses');
  });

  it('T-3 시도 제한 · B-3 쿼리 거부 · T-11 헤더 · B-4 쿠키', () => {
    const base = { ipMinute: 0, ip15m: 0, doc15m: 0, pair: { fails: 0, lockedUntil: null }, now: NOW };
    expect(judgeExchangeRate(base)).toBe('ok');
    expect(judgeExchangeRate({ ...base, pair: { fails: 5, lockedUntil: NOW + 1 } })).toBe(429);
    expect(judgeExchangeRate({ ...base, ipMinute: 5 })).toBe(429);
    expect(rejectSecretQuery('/s/doc_A?code=ABC')).toBe(true);
    expect(rejectSecretQuery('/s/doc_A?Token=x')).toBe(true);
    expect(rejectSecretQuery('/s/doc_A#t=x')).toBe(false);
    expect(SHARE_VIEW_HEADERS['X-Robots-Tag']).toBe('noindex, nofollow');
    expect(SHARE_VIEW_HEADERS['Cache-Control']).toContain('no-store');
    expect(SHARE_VIEW_HEADERS['Referrer-Policy']).toBe('no-referrer');
    expect(UNIFORM_DENY_BODY).toBe('{"error":"not_found"}');
    const ck = shareCookie('sid', NOW + 7 * 86_400_000, NOW);
    expect(ck).toMatch(/^__Secure-rp_share=sid; Path=\/api\/share; HttpOnly; Secure; SameSite=Lax; Max-Age=86400$/);
    expect(shareCookie('sid', NOW + 600_000, NOW)).toContain('Max-Age=600');
  });

  it('MED-1280-1 공유 세션 라우트는 전부 공유 쿠키 경로 아래 · 계정 열람은 계정 세션만', () => {
    for (const r of ACL_ROUTES) {
      const under = r.pattern === SHARE_COOKIE_PATH || r.pattern.startsWith(SHARE_COOKIE_PATH + '/');
      if (r.session === 'share' || r.session === 'none') expect(under, r.id).toBe(true);
    }
    expect(ACL_ROUTES.find((r) => r.id === 'doc.access')?.session).toBe('account');
    expect(ACL_ROUTES.find((r) => r.id === 'share.doc')).toMatchObject({ method: 'GET', session: 'share' });
    expect(shareCookie('sid', NOW + 600_000, NOW)).toContain(`Path=${SHARE_COOKIE_PATH};`);
  });

  it('MED-1280-2 잠금은 (IP, 문서) 짝 단위 · 문서는 속도 상한만 · 잠금 풀리면 실패 수 0', () => {
    expect(exchangeLockKey('ipA', 'doc_A')).not.toBe(exchangeLockKey('ipB', 'doc_A'));
    let a = { fails: 0, lockedUntil: null as number | null };
    for (let k = 0; k < 5; k++) a = nextPairLock(a, false, NOW);
    expect(a.lockedUntil).toBe(NOW + 15 * 60_000);
    const x = { ipMinute: 0, ip15m: 0, doc15m: 5, now: NOW };
    expect(judgeExchangeRate({ ...x, pair: a })).toBe(429); // 공격자 짝은 잠김
    expect(judgeExchangeRate({ ...x, pair: { fails: 0, lockedUntil: null } })).toBe('ok'); // 같은 문서, 다른 IP는 통과
    expect(judgeExchangeRate({ ...x, doc15m: 20, pair: { fails: 0, lockedUntil: null } })).toBe(429);
    const later = NOW + 15 * 60_000;
    expect(freshPairLock(a, later)).toEqual({ fails: 0, lockedUntil: null });
    expect(judgeExchangeRate({ ...x, now: later, pair: a })).toBe('ok');
    expect(nextPairLock(a, false, later)).toEqual({ fails: 1, lockedUntil: null });
    expect(nextPairLock({ fails: 3, lockedUntil: null }, true, NOW)).toEqual({ fails: 0, lockedUntil: null });
  });

  it('LOW-1280-4 코드 권한이 항목보다 낮으면 코드 권한 · 접속 코드 글자 편향 0', () => {
    const code: ShareCodeState = { codeId: 'c1', docId: 'doc_A', permission: 'view', expiresAt: NOW + 1000, maxUses: 5, usedCount: 0, mode: 'code-entry' };
    const s: Session = { kind: 'share', codeId: 'c1', docId: 'doc_A' };
    expect(az(s, 'view', { code })).toBe(true);
    expect(az(s, 'comment', { code })).toBe(false); // 항목 comment, 코드 view → view
    const spy = vi.spyOn(crypto, 'getRandomValues').mockImplementation(<T extends ArrayBufferView | null>(a: T): T => {
      const u = a as unknown as Uint8Array; const v = [30, 31, 62, 63, 94, 95, 126, 127, 254, 255];
      for (let k = 0; k < u.length; k++) u[k] = v[k % v.length]; return a;
    });
    try { expect(newAccessCode()).toBe('YZYZYZYZYZ'); } finally { spy.mockRestore(); }
  });
});
