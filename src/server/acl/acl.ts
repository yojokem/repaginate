// 0192 축12 ACL 계약 골격 (1269-피클 §5 · 1272-클로드B B-1~B-7) — 순수 판정·스키마·계약만. 미연결: functions/ 배선 0 · 배포 영향 0 · 상태 = 껍데기.
// 원칙: 모든 접근 판정은 authorize() 하나. 클라이언트 값으로 권한 상승 0. 거부는 전부 같은 404(존재 여부 누출 0).
// 가정(L2 계정 스키마 확정 전, 확정되면 이 파일만 맞춘다): users(id) 는 phase1/L2 0003 의 계정 표.
import { hmacHex } from '../sync/phase1';

export type Permission = 'view' | 'comment' | 'edit';
export type Action = 'view' | 'comment' | 'edit' | 'share' | 'delete';
export type Visibility = 'private' | 'users' | 'group' | 'code';
export type SubjectType = 'account' | 'group' | 'code';

export interface AclEntry {
  entryId: string;
  subjectType: SubjectType;
  subjectId: string; // account id · group id · code id (이메일 평문 0)
  permission: Permission;
  expiresAt?: number | null; // ms epoch
}
export interface DocumentAcl {
  docId: string;
  ownerAccountId: string;
  visibility: Visibility; // 'private' = 비상 스위치: entries 전부 무시(소유자만)
  entries: AclEntry[];
  updatedAt: number;
}
export interface ShareCodeState {
  codeId: string;
  docId: string;
  permission: Permission;
  expiresAt: number;
  maxUses: number | null; // null = 무제한
  usedCount: number;
  revokedAt?: number | null;
  mode: 'code-entry' | 'magic-link';
}
export type Session =
  | { kind: 'account'; accountId: string }
  | { kind: 'share'; codeId: string; docId: string } // 공유 열람 세션(B-4): 권한은 쿠키가 아니라 매 요청 codeId 재조회
  | { kind: 'guest' };

export type Decision = { allow: true; role: 'owner' | Permission } | { allow: false; status: 404 };
export const DENY: Decision = Object.freeze({ allow: false, status: 404 }) as Decision;

const RANK: Record<Permission, number> = { view: 1, comment: 2, edit: 3 };
const NEED: Record<Exclude<Action, 'share' | 'delete'>, number> = { view: 1, comment: 2, edit: 3 };

const live = (exp: number | null | undefined, now: number): boolean => exp == null || exp > now;

/**
 * 서버 정본 단일 판정. 호출부가 DB에서 읽어 넘기는 사실만 본다(요청 본문·localStorage 값 입력 0).
 * - acl 없음·권한 없음·만료·회수 → 모두 DENY(404).
 * - share·delete(·rotate·acl 변경)는 소유자 계정 세션만.
 * - memberGroupIds: 판정 시점에 그룹 표에서 조회한 값(캐시 0, 멤버 제거 즉시 반영). 그룹 중첩 없음.
 * - code: share 세션일 때 codeId 로 방금 읽은 코드 상태.
 */
export function authorize(i: {
  session: Session;
  docId: string;
  action: Action;
  acl: DocumentAcl | null;
  now: number;
  memberGroupIds?: readonly string[];
  code?: ShareCodeState | null;
}): Decision {
  const { session, acl, action, now } = i;
  if (!acl || acl.docId !== i.docId) return DENY;

  if (session.kind === 'account' && session.accountId === acl.ownerAccountId) return { allow: true, role: 'owner' };
  if (action === 'share' || action === 'delete') return DENY;
  if (acl.visibility === 'private') return DENY;

  let best = 0;
  if (session.kind === 'account') {
    const groups = new Set(i.memberGroupIds ?? []);
    for (const e of acl.entries) {
      if (!live(e.expiresAt, now)) continue;
      if ((e.subjectType === 'account' && e.subjectId === session.accountId) || (e.subjectType === 'group' && groups.has(e.subjectId))) {
        best = Math.max(best, RANK[e.permission]);
      }
    }
  } else if (session.kind === 'share') {
    const c = i.code;
    if (!c || c.codeId !== session.codeId || c.docId !== i.docId || session.docId !== i.docId) return DENY;
    if (c.revokedAt != null || !live(c.expiresAt, now)) return DENY;
    const entry = acl.entries.find((e) => e.subjectType === 'code' && e.subjectId === c.codeId && live(e.expiresAt, now));
    if (!entry) return DENY;
    best = Math.min(RANK[entry.permission], RANK[c.permission]);
  } else {
    return DENY;
  }
  if (best === 0 || best < NEED[action]) return DENY;
  const role = (Object.keys(RANK) as Permission[]).find((p) => RANK[p] === best) as Permission;
  return { allow: true, role };
}

// ── B-1 코드·토큰 생성 ───────────────────────────────────────────────
/** Crockford base32(I·L·O·U 없음) — 사람이 치는 접속 코드용. */
export const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const ACCESS_CODE_LEN = 10; // 50비트
export const LINK_TOKEN_BYTES = 16; // 128비트 → base64url 22자

const rnd = (n: number): Uint8Array => crypto.getRandomValues(new Uint8Array(n));

export function newLinkToken(): string {
  return btoa(String.fromCharCode(...rnd(LINK_TOKEN_BYTES))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function newAccessCode(): string {
  // 32 = 2^5 → 바이트 하위 5비트, 편향 0
  return Array.from(rnd(ACCESS_CODE_LEN), (b) => CODE_ALPHABET[b & 31]).join('');
}
/** 입력 정규화: 공백·하이픈 제거, 대문자, 혼동 글자 O→0, I·L→1. 형식 밖이면 null. */
export function normalizeAccessCode(raw: string): string | null {
  const s = raw.replace(/[\s-]/g, '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
  return s.length === ACCESS_CODE_LEN && [...s].every((ch) => CODE_ALPHABET.includes(ch)) ? s : null;
}
/** 저장용 해시(B-1 · 1272 §0-2): HMAC-SHA256, 용도 접두사 share:. 비밀값 교체 시 전 코드 무효. */
export const shareHash = (secret: string, kind: 'code' | 'link' | 'sid', value: string): Promise<string> =>
  hmacHex(secret, `share:${kind}:${value}`);

// ── 코드 발급 조건(1272 §0-3) ─────────────────────────────────────────
export const CODE_TTL_PRESETS_MS = [10 * 60_000, 3_600_000, 86_400_000, 7 * 86_400_000] as const;
export const CODE_DEFAULTS = { ttlMs: 86_400_000, maxUses: 5 as number | null, permission: 'view' as Permission };
export const CODE_MAX_TTL_MS = 30 * 86_400_000;
export const CODE_EDIT_MAX_TTL_MS = 86_400_000;
export const CODE_EDIT_MAX_USES = 5;

export function validateCodeSpec(s: { ttlMs: number; maxUses: number | null; permission: Permission }): 'ok' | 'bad-ttl' | 'bad-uses' | 'edit-limit' {
  if (!Number.isInteger(s.ttlMs) || s.ttlMs < 60_000 || s.ttlMs > CODE_MAX_TTL_MS) return 'bad-ttl';
  if (s.maxUses !== null && (!Number.isInteger(s.maxUses) || s.maxUses < 1 || s.maxUses > 1000)) return 'bad-uses';
  if (s.permission === 'edit' && (s.ttlMs > CODE_EDIT_MAX_TTL_MS || s.maxUses === null || s.maxUses > CODE_EDIT_MAX_USES)) return 'edit-limit';
  return 'ok';
}

// ── B-1 원자적 차감 · B-5 감사 로그 · 스키마 ─────────────────────────
/** 교환 1회 = 이 한 문장. 영향 행 0 이면 DENY(없음·만료·회수·소진 구분 없이). */
export const CONSUME_CODE_SQL =
  'UPDATE share_codes SET used_count = used_count + 1 WHERE code_hash = ? AND revoked_at IS NULL AND expires_at > ? AND (max_uses IS NULL OR used_count < max_uses) RETURNING code_id, doc_id, permission, expires_at';

export const ACL_SCHEMA = `
CREATE TABLE IF NOT EXISTS doc_acl (
  doc_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','users','group','code')),
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS acl_entries (
  entry_id TEXT PRIMARY KEY,
  doc_id TEXT NOT NULL REFERENCES doc_acl(doc_id) ON DELETE CASCADE,
  subject_type TEXT NOT NULL CHECK (subject_type IN ('account','group','code')),
  subject_id TEXT NOT NULL,
  permission TEXT NOT NULL CHECK (permission IN ('view','comment','edit')),
  expires_at INTEGER,
  UNIQUE (doc_id, subject_type, subject_id)
);
CREATE TABLE IF NOT EXISTS share_groups (
  group_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80)
);
CREATE TABLE IF NOT EXISTS share_group_members (
  group_id TEXT NOT NULL REFERENCES share_groups(group_id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, account_id)
);
CREATE TABLE IF NOT EXISTS share_codes (
  code_id TEXT PRIMARY KEY,
  doc_id TEXT NOT NULL REFERENCES doc_acl(doc_id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  mode TEXT NOT NULL CHECK (mode IN ('code-entry','magic-link')),
  permission TEXT NOT NULL CHECK (permission IN ('view','comment','edit')),
  expires_at INTEGER NOT NULL,
  max_uses INTEGER,
  used_count INTEGER NOT NULL DEFAULT 0,
  revoked_at INTEGER
);
CREATE TABLE IF NOT EXISTS share_sessions (
  sid_hash TEXT PRIMARY KEY,
  code_id TEXT NOT NULL REFERENCES share_codes(code_id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS share_audit (
  event_id TEXT PRIMARY KEY,
  doc_id TEXT NOT NULL,
  actor_hash TEXT NOT NULL,
  action TEXT NOT NULL,
  result TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS share_audit_no_update BEFORE UPDATE ON share_audit BEGIN SELECT RAISE(ABORT, 'append-only'); END;
CREATE TRIGGER IF NOT EXISTS share_audit_no_delete BEFORE DELETE ON share_audit BEGIN SELECT RAISE(ABORT, 'append-only'); END;
`.trim();

// ── API 계약(라우트 표) ──────────────────────────────────────────────
export type AclRouteId =
  | 'acl.get' | 'acl.patch' | 'code.create' | 'code.rotate' | 'share.revoke' | 'code.exchange' | 'doc.access' | 'share.doc'
  | 'group.list' | 'group.create' | 'group.patch' | 'group.delete';
export const ACL_ROUTES: ReadonlyArray<{ id: AclRouteId; method: 'GET' | 'POST' | 'PATCH' | 'DELETE'; pattern: string; session: 'owner' | 'account' | 'none' | 'share' }> = [
  { id: 'acl.get', method: 'GET', pattern: '/api/documents/:id/acl', session: 'owner' },
  { id: 'acl.patch', method: 'PATCH', pattern: '/api/documents/:id/acl', session: 'owner' },
  { id: 'code.create', method: 'POST', pattern: '/api/documents/:id/share/code', session: 'owner' },
  { id: 'code.rotate', method: 'POST', pattern: '/api/share/code/:id/rotate', session: 'owner' },
  { id: 'share.revoke', method: 'DELETE', pattern: '/api/share/:id', session: 'owner' },
  { id: 'code.exchange', method: 'POST', pattern: '/api/share/code/exchange', session: 'none' },
  // MED-1280-1: 계정 열람과 공유 열람을 경로로 분리. 공유 쿠키(Path=/api/share)는 /api/share/* 밖으로 안 나간다.
  { id: 'doc.access', method: 'GET', pattern: '/api/documents/:id/access', session: 'account' },
  { id: 'share.doc', method: 'GET', pattern: '/api/share/documents/:id', session: 'share' },
  { id: 'group.list', method: 'GET', pattern: '/api/groups', session: 'account' },
  { id: 'group.create', method: 'POST', pattern: '/api/groups', session: 'account' },
  { id: 'group.patch', method: 'PATCH', pattern: '/api/groups/:id', session: 'account' },
  { id: 'group.delete', method: 'DELETE', pattern: '/api/groups/:id', session: 'account' },
];

// ── B-3 · B-4 · B-6 응답 규칙 ────────────────────────────────────────
/** ?code= ?token= 쿼리는 400(로그·Referer 누출 차단). */
export function rejectSecretQuery(url: string): boolean {
  const q = new URL(url, 'https://x.invalid').searchParams;
  for (const k of q.keys()) if (/^(code|token|t|c|k|key|secret)$/i.test(k)) return true;
  return false;
}
export const SHARE_VIEW_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'X-Robots-Tag': 'noindex, nofollow',
  'Cache-Control': 'no-store, private',
  Vary: 'Cookie',
  'Referrer-Policy': 'no-referrer',
});
/** 균일 거부 본문: 없음·만료·회수·틀림·권한 없음 모두 같은 바이트. */
export const UNIFORM_DENY_BODY = '{"error":"not_found"}';
export const SHARE_SESSION_MAX_MS = 86_400_000;
/** 공유 쿠키 경로. 'share'·'none' 세션 라우트는 전부 이 아래(시험으로 고정), 계정 API는 밖. */
export const SHARE_COOKIE_PATH = '/api/share';
export function shareCookie(sid: string, codeExpiresAt: number, now: number): string {
  const ms = Math.max(0, Math.min(codeExpiresAt - now, SHARE_SESSION_MAX_MS));
  return `__Secure-rp_share=${sid}; Path=${SHARE_COOKIE_PATH}; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.floor(ms / 1000)}`;
}

// ── B-2 시도 제한 ────────────────────────────────────────────────────
// MED-1280-2: 잠금은 (IP 해시, 문서) 짝 단위. 문서 단위는 속도 상한만(잠금 0) → 남의 틀린 코드로 문서가 막히는 서비스 거부 차단.
export const EXCHANGE_LIMITS = { perIpMinute: 5, perIp15m: 10, perDoc15m: 20, lockAfterFails: 5, lockMs: 15 * 60_000 } as const;
/** 잠금 상태 저장 키. ipHash = HMAC 값(원 IP 저장 0). */
export const exchangeLockKey = (ipHash: string, docId: string): string => `xlock:${ipHash}:${docId}`;
export interface PairLock { fails: number; lockedUntil: number | null }
/** 잠금 시간이 지났으면 연속 실패 수를 0으로 되돌린 상태. */
export function freshPairLock(l: PairLock, now: number): PairLock {
  return l.lockedUntil != null && l.lockedUntil <= now ? { fails: 0, lockedUntil: null } : l;
}
/** 교환 결과 반영: 성공 = 0, 실패 = +1, 5회째에 15분 잠금. */
export function nextPairLock(l: PairLock, ok: boolean, now: number): PairLock {
  if (ok) return { fails: 0, lockedUntil: null };
  const f = freshPairLock(l, now).fails + 1;
  return f >= EXCHANGE_LIMITS.lockAfterFails ? { fails: f, lockedUntil: now + EXCHANGE_LIMITS.lockMs } : { fails: f, lockedUntil: null };
}
export function judgeExchangeRate(c: { ipMinute: number; ip15m: number; doc15m: number; pair: PairLock; now: number }): 'ok' | 429 {
  const p = freshPairLock(c.pair, c.now);
  if (p.lockedUntil != null) return 429;
  if (c.ipMinute >= EXCHANGE_LIMITS.perIpMinute || c.ip15m >= EXCHANGE_LIMITS.perIp15m || c.doc15m >= EXCHANGE_LIMITS.perDoc15m) return 429;
  return 'ok';
}
