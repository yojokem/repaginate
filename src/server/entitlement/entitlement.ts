// 0185 초안 (1223 §3 · MED-1222-2 · 1240 T4): Pro 권한을 브라우저 값이 아니라 서버가 정한다. 미연결(functions/ 배선 0) · 배포 영향 0.
// 가정(L2 스키마 확정 전, 확정되면 이 파일만 맞춘다):
//  A1. 사용자 DB(L2)가 계정별 권한 상태 { proSource: 'license' | 'none', licenseStatus } 를 정본으로 둔다.
//  A2. 베타 개방(BETA_PRO_OPEN, 1219)은 빌드·서버 설정값이며 요청 값으로 켜지지 않는다.
//  A3. 브라우저에는 짧은 만료의 서명 토큰만 주고, 순수 브라우저 기능(판형·키트·합치기·표기 제거)은 그 토큰을 검증해 연다.
//  A4. 서버 비밀값은 AUTH_SECRET과 분리된 ENTITLEMENT_SECRET(32자 이상)로 둔다(키 교체 시 세션 무효화와 분리).
// 편집 100% 무료 원칙(842) 불변: 판정 실패는 Pro만 닫고 편집은 막지 않는다.
import { hmacHex } from '../sync/phase1';

export const ENTITLEMENT_TTL_MS = 10 * 60_000; // 10분. 짧게 두고 만료 전 재발급.
export const ENTITLEMENT_VERSION = 1;

export type LicenseStatus = 'granted' | 'revoked' | 'unknown';
export type ProSource = 'beta' | 'license' | 'none';

export interface Entitlement {
  v: number;
  uid: string;
  pro: boolean;
  source: ProSource;
  exp: number; // ms epoch
}

/** 권한 판정(순수). 베타면 Pro. 라이선스는 granted만 Pro, revoked는 해제, unknown(5xx·429·네트워크)은 직전 판정 유지(polar-license LOW-P1 규칙 승계). */
export function resolveEntitlement(i: {
  betaOpen: boolean;
  licenseStatus: LicenseStatus;
  previousSource: ProSource;
}): { pro: boolean; source: ProSource } {
  if (i.betaOpen) return { pro: true, source: 'beta' };
  if (i.licenseStatus === 'granted') return { pro: true, source: 'license' };
  if (i.licenseStatus === 'revoked') return { pro: false, source: 'none' };
  // unknown은 직전에 라이선스로 열려 있던 계정만 유지한다. 베타로 열렸던 Pro는 베타가 닫히면 이어지지 않는다.
  return i.previousSource === 'license' ? { pro: true, source: 'license' } : { pro: false, source: 'none' };
}

const b64url = (s: string): string =>
  btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function fromB64url(s: string): string | null {
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
}

/** 길이가 달라도 일찍 끝나지 않는 비교. */
function safeEqual(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

const UID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const SOURCES: ReadonlySet<string> = new Set(['beta', 'license', 'none']);

export async function signEntitlement(secret: string, e: Omit<Entitlement, 'v'>): Promise<string> {
  if (!UID_RE.test(e.uid)) throw new Error('uid');
  const body = b64url(JSON.stringify({ v: ENTITLEMENT_VERSION, uid: e.uid, pro: e.pro, source: e.source, exp: e.exp }));
  return `${body}.${await hmacHex(secret, `ent:${body}`)}`;
}

/** 서명·만료·형식을 모두 확인한 권한만 돌려준다. 하나라도 어긋나면 null(= Pro 닫힘). */
export async function verifyEntitlement(secret: string, token: string, now: number): Promise<Entitlement | null> {
  if (typeof token !== 'string' || token.length > 512) return null;
  const dot = token.indexOf('.');
  if (dot <= 0 || dot !== token.lastIndexOf('.')) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!/^[0-9a-f]{64}$/.test(sig)) return null;
  if (!safeEqual(sig, await hmacHex(secret, `ent:${body}`))) return null;
  const raw = fromB64url(body);
  if (raw === null) return null;
  let p: unknown;
  try {
    p = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!p || typeof p !== 'object') return null;
  const o = p as Record<string, unknown>;
  if (o.v !== ENTITLEMENT_VERSION) return null;
  if (typeof o.uid !== 'string' || !UID_RE.test(o.uid)) return null;
  if (typeof o.pro !== 'boolean' || typeof o.source !== 'string' || !SOURCES.has(o.source)) return null;
  if (typeof o.exp !== 'number' || !Number.isFinite(o.exp) || o.exp <= now || o.exp > now + ENTITLEMENT_TTL_MS + 60_000) return null;
  if (o.pro !== (o.source !== 'none')) return null; // pro와 source 불일치 거부
  return { v: ENTITLEMENT_VERSION, uid: o.uid, pro: o.pro, source: o.source as ProSource, exp: o.exp };
}

/** 발급 도우미: 판정 + 서명을 한 번에. exp는 now + TTL. */
export async function issueEntitlement(
  secret: string,
  uid: string,
  input: { betaOpen: boolean; licenseStatus: LicenseStatus; previousSource: ProSource },
  now: number,
): Promise<{ token: string; entitlement: Entitlement }> {
  const r = resolveEntitlement(input);
  const entitlement: Entitlement = { v: ENTITLEMENT_VERSION, uid, pro: r.pro, source: r.source, exp: now + ENTITLEMENT_TTL_MS };
  return { token: await signEntitlement(secret, entitlement), entitlement };
}
