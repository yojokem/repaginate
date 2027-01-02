import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BETA_PRO_OPEN, ENABLE_PRO_UI, resolveFeatureGate } from '../../src/ui/pro-modal';
import { expectProSwitchIntact } from '../helpers/pro-switch';

// 0178 (1219): 베타 Pro 개방 스위치 단일 핀. 베타 종료 = src/ui/pro-modal.ts 1줄 + 아래 RELEASE 1줄.
const RELEASE_BETA_PRO_OPEN = true;

describe('0178 베타 Pro 개방 스위치(BETA_PRO_OPEN) 단일 핀', () => {
  it('1. 스위치 값은 릴리스 핀과 같다(베타 중 = true)', () => {
    expect(BETA_PRO_OPEN).toBe(RELEASE_BETA_PRO_OPEN);
  });

  it('2. 선언 1곳 · 재대입 0 · 결제 UI 스위치와 분리', () => {
    expectProSwitchIntact();
    expect(ENABLE_PRO_UI).toBe(false);
  });

  it('3. 베타 중: 라이선스 없이도 Pro 기능 열림 · 결제 유도 0', () => {
    expect(resolveFeatureGate(false, false, true)).toEqual({ isPro: true, showUpgradeCta: false });
    expect(resolveFeatureGate(false, true, true)).toEqual({ isPro: true, showUpgradeCta: false });
    expect(resolveFeatureGate(true, true, true)).toEqual({ isPro: true, showUpgradeCta: false });
  });

  it('4. 베타 종료(false) 왕복: 한 곳만 바꾸면 기존 잠금 규칙으로 돌아간다', () => {
    expect(resolveFeatureGate(false, false, false)).toEqual({ isPro: false, showUpgradeCta: false });
    expect(resolveFeatureGate(true, false, false)).toEqual({ isPro: false, showUpgradeCta: false });
    expect(resolveFeatureGate(false, true, false)).toEqual({ isPro: false, showUpgradeCta: true });
    expect(resolveFeatureGate(true, true, false)).toEqual({ isPro: true, showUpgradeCta: false });
  });

  it('5. 호출부는 resolveFeatureGate만 거친다(BETA_PRO_OPEN 직접 참조는 pro-modal.ts 1파일)', () => {
    const app = readFileSync('src/ui/app.ts', 'utf8');
    const landing = readFileSync('src/ui/landing.ts', 'utf8');
    expect(app).not.toContain('BETA_PRO_OPEN');
    expect(landing).not.toContain('BETA_PRO_OPEN');
  });
});
