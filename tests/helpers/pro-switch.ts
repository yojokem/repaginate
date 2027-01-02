// 0175: Pro 스위치 단일 지점 가드(1194 W2). 기능 시험은 플래그 "값"을 고정하지 않고
// 선언 형태(1곳, boolean 리터럴, 재대입 0)와 게이트 일관성만 본다. 값 고정은 tests/ui/pro-switch-0175.test.ts 한 곳.
import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { BETA_PRO_OPEN, ENABLE_PRO_UI, resolveFeatureGate } from '../../src/ui/pro-modal';

export function expectProSwitchIntact(): void {
  const src = readFileSync('src/ui/pro-modal.ts', 'utf8');
  expect(src.match(/^export const ENABLE_PRO_UI = (?:true|false);$/gm) ?? []).toHaveLength(1);
  expect(src.match(/ENABLE_PRO_UI\s*=(?!=)/g) ?? []).toHaveLength(1);
  expect(typeof ENABLE_PRO_UI).toBe('boolean');
  // 0178: 베타 스위치(BETA_PRO_OPEN)도 선언 1곳 · 재대입 0. 게이트 기대값은 두 스위치 값에서 계산한다(값 고정 0).
  expect(src.match(/^export const BETA_PRO_OPEN = (?:true|false);$/gm) ?? []).toHaveLength(1);
  expect(src.match(/BETA_PRO_OPEN\s*=(?!=)/g) ?? []).toHaveLength(1);
  expect(resolveFeatureGate(true).isPro).toBe(ENABLE_PRO_UI || BETA_PRO_OPEN);
  expect(resolveFeatureGate(false)).toEqual({ isPro: BETA_PRO_OPEN, showUpgradeCta: ENABLE_PRO_UI && !BETA_PRO_OPEN });
}
