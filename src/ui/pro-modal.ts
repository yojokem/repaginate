export type ProLocale = 'ko' | 'en';

// Phase 1 / v0.1(1/5)은 전 기능 무료 단일 버전 — v0.2(1/19)에서만 true 전환
export const ENABLE_PRO_UI = false;

// 181 §2-2 · 182 §2-2 확정 SSOT Checkout Link (Repaginate Pro Main, $29 1회성)
export const POLAR_PRO_CHECKOUT_URL =
  'https://buy.polar.sh/polar_cl_Fy1x0v2HFUqcDZt5hXCX2l3ZCofaiOXmN5RTD1YMASH';

export interface FeatureGate {
  isPro: boolean;
  showUpgradeCta: boolean;
}

export function resolveFeatureGate(isPro: boolean, enableProUi = ENABLE_PRO_UI): FeatureGate {
  return {
    isPro: enableProUi ? isPro : false,
    showUpgradeCta: enableProUi && !isPro,
  };
}

// 165 §1-4 · 186 B-3 · 187 §3 · 190 §1·§2 SSOT 정본 (단일가 $29 · "100%" 및 "Pro 프리셋" 금지)
export const PRO_MODAL_COPY: Record<
  ProLocale,
  { title: string; bullets: readonly string[]; cta: string; keyLabel: string; close: string }
> = {
  ko: {
    title: 'Repaginate Pro ($29 한 번 결제)',
    bullets: [
      'PDF 하단 Repaginate 표기 제거',
      'v0.x 기간 추가 템플릿 팩 포함 (v0.2 1/19 예정)',
      '원문은 브라우저 안에서 처리하며 서버로 보내지 않습니다',
      '구매 후 14일 이내 이유 없이 전액 환불 (영업일 기준 48시간 이내 답변)',
    ],
    cta: 'Repaginate Pro 구매 ($29 1회성)',
    keyLabel: '이미 라이선스 키가 있나요?',
    close: '닫기',
  },
  en: {
    title: 'Repaginate Pro ($29, one-time)',
    bullets: [
      'Removes the Repaginate footer mark',
      'Includes template packs added during v0.x (planned from v0.2, Jan 19)',
      'Your text is processed in your browser and is not uploaded.',
      'Full refund within 14 days, no questions asked',
    ],
    cta: 'Get Repaginate Pro ($29 one-time)',
    keyLabel: 'Already have a license key?',
    close: 'Close',
  },
};

export function createProModal(opts: {
  locale: ProLocale;
  checkoutUrl?: string;
  onActivateKey: (rawKey: string) => Promise<boolean>;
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
  buyLink.textContent = copy.cta;
  buyLink.addEventListener('click', () => {
    opts.onCheckoutOpen?.();
  });

  const keyInput = document.createElement('input');
  keyInput.type = 'text';
  keyInput.placeholder = copy.keyLabel;
  const activateBtn = document.createElement('button');
  activateBtn.type = 'button';
  activateBtn.textContent = 'OK';
  activateBtn.addEventListener('click', async () => {
    const ok = await opts.onActivateKey(keyInput.value);
    if (ok) dialog.close();
  });

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = copy.close;
  closeBtn.addEventListener('click', () => dialog.close());

  dialog.append(heading, list, buyLink, keyInput, activateBtn, closeBtn);
  document.body.appendChild(dialog);
  return {
    open: () => dialog.showModal(),
    close: () => dialog.close(),
    destroy: () => dialog.remove(),
  };
}
