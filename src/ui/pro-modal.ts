export type ProLocale = 'ko' | 'en';

// Phase 1 / v0.1(1/5)은 전 기능 무료 단일 버전 — v0.2(1/19)에서만 true 전환
export const ENABLE_PRO_UI = false;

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

export const PRO_MODAL_COPY: Record<
  ProLocale,
  { title: string; bullets: readonly string[]; cta: string; keyLabel: string; close: string }
> = {
  ko: {
    title: '월 구독 없이 한 번 결제로 클린 A4 PDF',
    bullets: [
      '하단 Repaginate 표기 제거 (제출·인쇄용)',
      '100% 브라우저 로컬 처리 (원문 외부 전송 0)',
      '구매일로부터 14일 이내 전액 환불 (접수 후 48시간 이내 처리)',
    ],
    cta: 'Pro 평생 이용권 구매 ($25~$29)',
    keyLabel: '이미 라이선스 키가 있나요?',
    close: '닫기',
  },
  en: {
    title: 'One-time payment. Zero subscription. Print-ready A4.',
    bullets: [
      'Remove subtle footer mark for clean handouts',
      '100% local in-browser WASM (zero uploads)',
      '14-day full refund (processed within 48h)',
    ],
    cta: 'Get Lifetime Pro ($25–$29)',
    keyLabel: 'Already have a license key?',
    close: 'Close',
  },
};

export function createProModal(opts: {
  locale: ProLocale;
  checkoutUrl: string;
  onActivateKey: (rawKey: string) => Promise<boolean>;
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
  buyLink.href = opts.checkoutUrl;
  buyLink.target = '_blank';
  buyLink.rel = 'noopener noreferrer';
  buyLink.textContent = copy.cta;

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
