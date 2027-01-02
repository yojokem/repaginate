import { describe, expect, it } from 'vitest';
import { ENABLE_PRO_UI, resolveFeatureGate } from '../../src/ui/pro-modal';
import { expectProSwitchIntact } from '../helpers/pro-switch';

// 0175 (1194 W2): 운영자 최종 스위치 전용 핀(1159). v0.2 전환 = src/ui/pro-modal.ts 1줄 + 아래 RELEASE 1줄.
// 다른 시험은 값을 고정하지 않으므로 true 전환 시 실패는 이 파일 1건(의도된 확인 지점)만 남는다.
const RELEASE_ENABLE_PRO_UI = false;

describe('0175 Pro 스위치 단일 핀', () => {
  it('플래그 값은 릴리스 핀과 같다', () => {
    expect(ENABLE_PRO_UI).toBe(RELEASE_ENABLE_PRO_UI);
  });
  it('선언 1곳 · 재대입 0 · 게이트 일관', () => {
    expectProSwitchIntact();
  });
  it('양쪽 값에서 게이트 분기가 맞다', () => {
    // 0178: 결제 UI 분기만 보므로 베타 스위치는 끈 상태(false)로 명시한다.
    expect(resolveFeatureGate(true, false, false)).toEqual({ isPro: false, showUpgradeCta: false });
    expect(resolveFeatureGate(false, false, false)).toEqual({ isPro: false, showUpgradeCta: false });
    expect(resolveFeatureGate(true, true, false)).toEqual({ isPro: true, showUpgradeCta: false });
    expect(resolveFeatureGate(false, true, false)).toEqual({ isPro: false, showUpgradeCta: true });
  });
});
