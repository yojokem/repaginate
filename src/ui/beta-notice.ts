// 0180 (1225-Muse L8 · 1219): 베타 카피 확정본과 표시 요소. 문자열은 1225 §1 그대로이며 축약·의역 금지.
// 스위치는 resolveFeatureGate 하나만 거친다. 베타가 끝나면(게이트 닫힘) 배지·안내는 생성 0, 요금제 문구는 기존 문구로 돌아간다.
import { resolveFeatureGate } from './pro-modal';

export const BETA_COPY = Object.freeze({
  ko: Object.freeze({
    betaBadge: '베타 기간 무료',
    betaSub: '편집은 언제나 무료예요. 베타 기간에는 Pro 기능까지 무료예요.',
    betaAppNote: '베타 기간에는 Pro 기능까지 무료예요. 편집은 언제나 무료예요.',
    betaProGate: '베타 기간 무료로 열려 있어요',
    pricingFreeDetail: '베타 기간에는 Pro 기능까지 무료라 PDF 하단 표기도 빠져요',
  }),
  en: Object.freeze({
    betaBadge: 'Free during beta',
    betaSub: 'Editing is always free. During beta, Pro features are free too.',
    betaAppNote: 'Pro features are free during beta. Editing is always free.',
    betaProGate: 'Open free during beta',
    pricingFreeDetail: 'During beta, Pro features are free too, so PDFs carry no footer mark',
  }),
});

/** 라이선스도 결제 UI도 없는 상태에서 Pro가 열려 있으면 베타 개방 중이다. */
export function isBetaOpen(): boolean {
  return resolveFeatureGate(false, false).isPro;
}

function textEl(tag: 'p' | 'span', className: string, testid: string, text: string): HTMLElement {
  const el = document.createElement(tag);
  el.className = className;
  el.dataset.testid = testid;
  el.textContent = text;
  return el;
}

/** 랜딩 히어로: 배지 + 한 줄. 베타가 아니면 빈 배열. */
export function createLandingBetaNotice(open = isBetaOpen()): HTMLElement[] {
  if (!open) return [];
  return [
    textEl('span', 'rp-beta-badge rp-landing-beta', 'landing-beta-badge', BETA_COPY.ko.betaBadge),
    textEl('p', 'rp-landing-beta-sub', 'landing-beta-sub', BETA_COPY.ko.betaSub),
  ];
}

/** /app 상단 바 배지. 상태 표시라 닫기 버튼 없음. */
export function createAppBetaBadge(open = isBetaOpen()): HTMLElement[] {
  if (!open) return [];
  const el = textEl('span', 'rp-beta-badge', 'app-beta-badge', BETA_COPY.ko.betaBadge);
  el.title = BETA_COPY.ko.betaAppNote;
  el.setAttribute('role', 'note');
  el.setAttribute('aria-label', BETA_COPY.ko.betaAppNote);
  return [el];
}

/** Pro 진입점 옆 작은 표기. */
export function createBetaProGateNote(open = isBetaOpen()): HTMLElement[] {
  return open ? [textEl('span', 'rp-beta-gate', 'beta-pro-gate', BETA_COPY.ko.betaProGate)] : [];
}

export function resolvePricingFreeDetail(standard: string, open = isBetaOpen()): string {
  return open ? BETA_COPY.ko.pricingFreeDetail : standard;
}
