/**
 * 0030 · 497 ④ PWA (498-Muse §3): 서비스 워커 등록 + 오프라인 안내 1줄.
 * 운영 빌드에서만 등록(dev·vitest 무영향). 원문은 캐시·전송하지 않는다.
 */
export type Lang = 'ko' | 'en';

export const OFFLINE_COPY = Object.freeze({
  ko: '오프라인이에요. 원문은 이 기기에 그대로 있어요.',
  en: "You're offline. Your text is still on this device.",
});

export function offlineMessage(lang: Lang): string {
  return OFFLINE_COPY[lang];
}

export function pickLang(navLang: string | undefined | null): Lang {
  return (navLang ?? '').toLowerCase().startsWith('ko') ? 'ko' : 'en';
}

interface SwNavigator {
  serviceWorker?: { register(url: string, opts?: { scope?: string }): Promise<unknown> };
}

/** 지원 브라우저·운영 빌드에서만 /sw.js 등록. 실패는 조용히 무시(앱 동작 무영향). */
export async function registerServiceWorker(nav: SwNavigator = navigator as unknown as SwNavigator, prod: boolean = (import.meta as { env?: { PROD?: boolean } }).env?.PROD === true): Promise<boolean> {
  if (!prod || !nav.serviceWorker) return false;
  try {
    await nav.serviceWorker.register('/sw.js', { scope: '/' });
    return true;
  } catch {
    return false;
  }
}

/** 오프라인일 때만 화면 상단에 안내 1줄(role=status). 반환값은 해제 함수. */
export function mountOfflineNotice(doc: Document = document, win: Window = window): () => void {
  const el = doc.createElement('div');
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.className = 'rp-offline-notice';
  el.textContent = offlineMessage(pickLang(win.navigator.language));
  el.hidden = win.navigator.onLine !== false;
  doc.body.prepend(el);
  const sync = () => { el.hidden = win.navigator.onLine !== false; };
  win.addEventListener('online', sync);
  win.addEventListener('offline', sync);
  return () => {
    win.removeEventListener('online', sync);
    win.removeEventListener('offline', sync);
    el.remove();
  };
}
