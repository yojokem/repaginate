import type { LicenseValidateReason, LicenseValidationResult } from '../lib/polar-license';

export type ProLocale = 'ko' | 'en';

// Phase 1 / v0.1(1/5)은 전 기능 무료 단일 버전 — v0.2(1/19)에서만 true 전환
export const ENABLE_PRO_UI = false;

// 181 §2-2 · 182 §2-2 확정 SSOT Checkout Link (Repaginate Pro Main, $29 1회성)
export const POLAR_PRO_CHECKOUT_URL =
  'https://buy.polar.sh/polar_cl_Fy1x0v2HFUqcDZt5hXCX2l3ZCofaiOXmN5RTD1YMASH';

// 1219 (운영자 18:15 "베타 기간 동안 프로는 쓸 수 있게"): 베타 동안 Pro 기능을 결제 없이 연다.
// 결제 UI(ENABLE_PRO_UI)와 별개의 단일 스위치. 베타 종료 = 이 1줄을 false로 + tests/ui/beta-switch-0178.test.ts 핀 1줄.
export const BETA_PRO_OPEN = true;

export interface FeatureGate {
  isPro: boolean;
  showUpgradeCta: boolean;
}

export function resolveFeatureGate(isPro: boolean, enableProUi = ENABLE_PRO_UI, betaProOpen = BETA_PRO_OPEN): FeatureGate {
  // 0178: 베타 중에는 게이트를 모두 열고 결제 유도(업그레이드 CTA)는 띄우지 않는다. 새 게이트 0 · 편집 잠금 0.
  if (betaProOpen) return { isPro: true, showUpgradeCta: false };
  return {
    isPro: enableProUi ? isPro : false,
    showUpgradeCta: enableProUi && !isPro,
  };
}

// 165 §1-4 · 186 B-3 · 187 §3 · 190 §1·§2 SSOT 정본 (단일가 $29 · "100%" 및 "Pro 프리셋" 금지)
// 0175b (1206-피클 §5): 모달 카피 고정 날짜 0건 ("1월 5일"·"January 5" 제거, 시제 규칙 유지).
// 0082: 848-Muse §2(KR)·§3(EN) 모달 카피 정본 반영 (850 §5-2). 시제 규칙: 1/5 출시분 "출시 시 사용할 수 있습니다",
// 준비 중 "목표로 준비 중", v0.2 "예정". 출시 전 현재형 "제공합니다" 0건. 환불·원문 처리 줄은 281·SSOT 유지.
// 브랜드 키트 줄은 807 ③ 조건부: 1/2 QA에서 컷되면 같은 날 이 줄을 내린다.
export const PRO_MODAL_COPY: Record<
  ProLocale,
  { title: string; bullets: readonly string[]; cta: string; keyLabel: string; close: string }
> = {
  ko: {
    title: '편집은 무료, Pro는 시간을 아낍니다',
    bullets: [
      '문서 편집·기본 조판·제출용 PDF까지 무료로 끝낼 수 있습니다.',
      'Pro $29 1회 결제로 출시 시 논문·전자책·핸드아웃 고급 판형 3종과 PDF 하단 표기 제거를 사용할 수 있습니다.',
      '브랜드 키트 저장·재사용은 같은 출시를 목표로 준비 중입니다.',
      '여러 문서를 1권으로 합치는 병합·배치는 v0.2에 예정되어 있습니다.',
      '무료 PDF 하단에는 작은 "Typeset with Repaginate" 표기가 들어갑니다.',
      '구독이 아닙니다. 한 번 결제하면 계속 씁니다.',
      '원문은 브라우저 안에서 처리하며 서버로 보내지 않습니다',
      '구매 후 14일 이내 이유 없이 전액 환불 (영업일 기준 48시간 이내 답변). 환불 시 라이선스 키는 즉시 비활성화됩니다.',
    ],
    cta: 'Pro로 완성하기 · $29',
    keyLabel: '이미 라이선스 키가 있나요?',
    close: '닫기',
  },
  en: {
    title: 'Editing is free. Pro saves you time.',
    bullets: [
      'Edit documents, typeset with the basic layouts, and export submission-ready PDFs for free.',
      'With a one-time Pro payment of $29, the launch release adds three advanced layouts (Academic, Book, Handout) and removes the footer credit from your PDFs.',
      'Saved brand kits are being prepared for the same release.',
      'Merging multiple documents into one volume and batch export are planned for v0.2.',
      'Free PDFs carry a small "Typeset with Repaginate" credit at the bottom.',
      'Not a subscription. Pay once, keep using it.',
      'Your text is processed in your browser and is not uploaded.',
      'Full refund within 14 days, no questions asked. Refunded license keys are deactivated immediately.',
    ],
    cta: 'Finish with Pro · $29',
    keyLabel: 'Already have a license key?',
    close: 'Close',
  },
};

// 208 §3: VITE_POLAR_ORG_ID 누락(missing_org_id) 포함 라이선스 검증 상태 안전 안내 (내부 변수명·스택·키 원문 노출 0)
export const PRO_LICENSE_STATUS_COPY: Record<ProLocale, Record<LicenseValidateReason, string>> = {
  ko: {
    valid: 'Repaginate Pro가 활성화되었습니다.',
    empty: '라이선스 키를 입력해 주세요.',
    missing_org_id: '현재 라이선스 확인 설정을 준비 중입니다. 잠시 후 다시 시도하거나 support@repaginate.app으로 문의해 주세요.',
    invalid: '유효하지 않은 라이선스 키입니다. 구매 확인 메일의 키를 다시 확인해 주세요.',
    network_error: '일시적인 연결 오류가 발생했습니다. 이미 활성화했다면 그 상태는 그대로 유지됩니다. 잠시 후 다시 시도해 주세요.',
    schema_error: '라이선스 응답을 확인하지 못했습니다. 이미 활성화했다면 그 상태는 그대로 유지됩니다. support@repaginate.app으로 문의해 주세요.',
  },
  en: {
    valid: 'Repaginate Pro is now active.',
    empty: 'Please enter your license key.',
    missing_org_id: 'License verification is being configured. Please try again later or contact support@repaginate.app.',
    invalid: 'That license key is not valid. Please check your purchase confirmation email.',
    network_error: 'Temporary connection error. Any active license stays cached; please try again shortly.',
    schema_error: 'Could not read the license response. Any active license stays cached; please contact support@repaginate.app.',
  },
};

export function resolveLicenseFeedback(reason: LicenseValidateReason, locale: ProLocale = 'ko'): string {
  return PRO_LICENSE_STATUS_COPY[locale][reason];
}

export function createProModal(opts: {
  locale: ProLocale;
  checkoutUrl?: string;
  onActivateKey: (rawKey: string) => Promise<boolean | LicenseValidationResult>;
  onCheckoutOpen?: () => void;
}): { open: () => void; close: () => void; destroy: () => void } {
  if (!ENABLE_PRO_UI) {
    return { open: () => {}, close: () => {}, destroy: () => {} };
  }
  const copy = PRO_MODAL_COPY[opts.locale];
  const dialog = document.createElement('dialog');
  dialog.className = 'rp-pro-modal';
  dialog.setAttribute('aria-label', copy.title);

  const heading = document.createElement('h2');
  heading.textContent = copy.title;
  // 0086 (865-클로드C §1): 열 때 첫 포커스를 제목에 둔다. CTA 자동 포커스로 맨 아래까지 스크롤되던 현상 방지
  heading.tabIndex = -1;
  heading.autofocus = true;
  const list = document.createElement('ul');
  for (const b of copy.bullets) {
    const li = document.createElement('li');
    li.textContent = b;
    list.appendChild(li);
  }
  const buyLink = document.createElement('a');
  buyLink.href = opts.checkoutUrl ?? POLAR_PRO_CHECKOUT_URL;
  buyLink.target = '_blank';
  buyLink.rel = 'noopener noreferrer';
  buyLink.className = 'rp-pro-cta';
  buyLink.textContent = copy.cta;
  buyLink.addEventListener('click', () => {
    opts.onCheckoutOpen?.();
  });

  const keyInput = document.createElement('input');
  keyInput.type = 'text';
  keyInput.placeholder = copy.keyLabel;
  const statusNote = document.createElement('p');
  statusNote.className = 'rp-pro-status';
  statusNote.setAttribute('role', 'status');
  statusNote.setAttribute('aria-live', 'polite');

  const activateBtn = document.createElement('button');
  activateBtn.type = 'button';
  activateBtn.textContent = 'OK';
  activateBtn.addEventListener('click', async () => {
    activateBtn.disabled = true;
    statusNote.textContent = '';
    try {
      const outcome = await opts.onActivateKey(keyInput.value);
      const ok = typeof outcome === 'boolean' ? outcome : outcome.ok;
      const reason: LicenseValidateReason = typeof outcome === 'boolean' ? (outcome ? 'valid' : 'invalid') : outcome.reason;
      statusNote.textContent = resolveLicenseFeedback(reason, opts.locale);
      if (ok) dialog.close();
    } catch {
      // LOW-D2 (221·222): onActivateKey reject 시 미처리 예외 방지 및 안전한 연결 오류 안내 표시
      statusNote.textContent = resolveLicenseFeedback('network_error', opts.locale);
    } finally {
      activateBtn.disabled = false;
    }
  });

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = copy.close;
  closeBtn.addEventListener('click', () => dialog.close());

  dialog.append(heading, list, buyLink, keyInput, activateBtn, statusNote, closeBtn);
  document.body.appendChild(dialog);
  return {
    open: () => {
      dialog.showModal();
      // 0086: 브라우저가 다른 요소로 포커스·스크롤해도 제목과 첫 bullet이 첫 화면에 보이게 한다
      heading.focus({ preventScroll: true });
      dialog.scrollTop = 0;
    },
    close: () => dialog.close(),
    destroy: () => dialog.remove(),
  };
}
