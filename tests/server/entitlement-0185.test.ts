import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  ENTITLEMENT_TTL_MS,
  issueEntitlement,
  resolveEntitlement,
  signEntitlement,
  verifyEntitlement,
} from '../../src/server/entitlement/entitlement';

// 0185 초안 (1223 §3 · MED-1222-2): Pro 서버 판정. 가정 A1~A4는 src 머리말.
const SECRET = 's'.repeat(32);
const NOW = 1_800_000_000_000;

describe('0185 Pro 서버 판정(초안)', () => {
  it('1. 판정: 베타면 Pro · granted만 Pro · revoked 해제 · unknown은 직전 유지', () => {
    expect(resolveEntitlement({ betaOpen: true, licenseStatus: 'revoked', previousSource: 'none' })).toEqual({ pro: true, source: 'beta' });
    expect(resolveEntitlement({ betaOpen: false, licenseStatus: 'granted', previousSource: 'none' })).toEqual({ pro: true, source: 'license' });
    expect(resolveEntitlement({ betaOpen: false, licenseStatus: 'revoked', previousSource: 'license' })).toEqual({ pro: false, source: 'none' });
    expect(resolveEntitlement({ betaOpen: false, licenseStatus: 'unknown', previousSource: 'license' })).toEqual({ pro: true, source: 'license' });
    expect(resolveEntitlement({ betaOpen: false, licenseStatus: 'unknown', previousSource: 'none' })).toEqual({ pro: false, source: 'none' });
    // 베타 동안의 Pro는 베타가 닫힌 뒤 라이선스 확인 실패로 이어지지 않는다.
    expect(resolveEntitlement({ betaOpen: false, licenseStatus: 'unknown', previousSource: 'beta' })).toEqual({ pro: false, source: 'none' });
  });

  it('2. 발급한 토큰은 검증 통과, 만료 전까지만', async () => {
    const { token, entitlement } = await issueEntitlement(SECRET, 'user_1', { betaOpen: false, licenseStatus: 'granted', previousSource: 'none' }, NOW);
    expect(await verifyEntitlement(SECRET, token, NOW + 1)).toEqual(entitlement);
    expect(await verifyEntitlement(SECRET, token, NOW + ENTITLEMENT_TTL_MS)).toBeNull();
  });

  it('3. 위조: 다른 비밀값 · 본문 바꿔치기 · 서명 변형 · 형식 깨짐은 모두 거부', async () => {
    const free = await signEntitlement(SECRET, { uid: 'user_1', pro: false, source: 'none', exp: NOW + 1000 });
    const [body, sig] = free.split('.');
    const forgedBody = btoa(JSON.stringify({ v: 1, uid: 'user_1', pro: true, source: 'license', exp: NOW + 1000 })).replace(/=+$/, '');
    expect(await verifyEntitlement('t'.repeat(32), free, NOW)).toBeNull();
    expect(await verifyEntitlement(SECRET, `${forgedBody}.${sig}`, NOW)).toBeNull();
    expect(await verifyEntitlement(SECRET, `${body}.${sig.slice(0, -1)}0`, NOW)).toBeNull();
    for (const bad of ['', 'x', `${body}`, `${body}..${sig}`, `${body}.${sig}.x`, 'a'.repeat(600)]) {
      expect(await verifyEntitlement(SECRET, bad, NOW)).toBeNull();
    }
  });

  it('4. 서명이 맞아도 pro·source 불일치 또는 먼 미래 만료는 거부', async () => {
    const mismatch = await signEntitlement(SECRET, { uid: 'u', pro: true, source: 'none', exp: NOW + 1000 });
    expect(await verifyEntitlement(SECRET, mismatch, NOW)).toBeNull();
    const farFuture = await signEntitlement(SECRET, { uid: 'u', pro: true, source: 'license', exp: NOW + 24 * 3_600_000 });
    expect(await verifyEntitlement(SECRET, farFuture, NOW)).toBeNull();
  });

  it('5. 비밀값 32자 미만이면 발급 자체가 실패(hmacHex 규칙)', async () => {
    await expect(signEntitlement('short', { uid: 'u', pro: false, source: 'none', exp: NOW + 1 })).rejects.toThrow('AUTH_SECRET too short');
  });

  it('6. 미연결: functions/·src/ui·src/lib 어디서도 아직 import하지 않음(초안 단계)', () => {
    const app = readFileSync('src/ui/app.ts', 'utf8');
    expect(app).not.toContain('entitlement/entitlement');
    const src = readFileSync('src/server/entitlement/entitlement.ts', 'utf8');
    expect(src).not.toMatch(/localStorage|sessionStorage|document\.|fetch\(/);
  });
});
