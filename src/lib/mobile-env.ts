import type { PresetId } from './rpage-io';
import { stripCheckoutIdFromUrl } from './prefill';

export type InAppBrowserName = 'kakaotalk' | 'instagram' | 'facebook' | 'line' | 'naver';

export interface MobileEnv {
  isInAppBrowser: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  inAppName: InAppBrowserName | null;
}

export type PdfExportOutcome = 'web_share' | 'cancelled' | 'window_open' | 'download';

const RESERVED_WIN_RE = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;

function detectInAppName(ua: string): InAppBrowserName | null {
  if (/KAKAOTALK/i.test(ua)) return 'kakaotalk';
  if (/Instagram/i.test(ua)) return 'instagram';
  if (/FBAN|FBAV/i.test(ua)) return 'facebook';
  if (/Line\//i.test(ua)) return 'line';
  if (/NAVER/i.test(ua)) return 'naver';
  return null;
}

export function detectMobileEnv(ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''): MobileEnv {
  const inAppName = detectInAppName(ua);
  const isInAppBrowser = inAppName !== null;
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (ua.includes('Macintosh') && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  return { isInAppBrowser, isIOS, isAndroid, inAppName };
}

export function buildInAppGuidance(env: MobileEnv): string {
  switch (env.inAppName) {
    case 'kakaotalk':
      return '카카오톡 인앱 브라우저에서는 PDF 저장이 제한될 수 있어요. 우측 ⋯ → 다른 브라우저로 열기(Safari/Chrome)를 이용해 주세요.';
    case 'instagram':
      return '인스타그램 인앱 브라우저에서는 PDF 저장이 제한될 수 있어요. 우측 상단 ⋯ → 외부 브라우저에서 열기를 이용해 주세요.';
    case 'line':
      return 'LINE 인앱 브라우저에서는 PDF 저장이 제한될 수 있어요. 우측 하단 ⋯ → 기본 브라우저로 열기를 이용해 주세요.';
    case 'naver':
      return '네이버 인앱 브라우저에서는 PDF 저장이 제한될 수 있어요. 메뉴 → Safari/Chrome으로 열어 주세요.';
    default:
      return '인앱 브라우저에서는 PDF 저장이 제한될 수 있어요. 우측 상단 ⋯ → Safari/Chrome으로 열어 주세요.';
  }
}

export async function copyShareableUrl(
  href = typeof location !== 'undefined' ? location.href : '',
  clipboard: { writeText: (text: string) => Promise<void> } | null =
    typeof navigator !== 'undefined' && navigator.clipboard ? navigator.clipboard : null,
): Promise<boolean> {
  if (!href || !clipboard) return false;
  let safeHref = href;
  try {
    const scrubbed = stripCheckoutIdFromUrl(href);
    if (scrubbed) {
      const origin = new URL(href).origin;
      safeHref = `${origin}${scrubbed}`;
    }
  } catch {
    safeHref = href;
  }
  try {
    await clipboard.writeText(safeHref);
    return true;
  } catch {
    return false;
  }
}

// 112-클로드B R4: 날짜 폴백은 UTC toISOString 대신 로컬(KST) 연월일을 쓴다.
export function localDateStamp(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

export function buildPdfFilename(markdown: string, preset: PresetId): string {
  const firstLine = markdown
    .split('\n')
    .map((l) => l.replace(/^#+\s*/, '').trim())
    .find((l) => l.length > 0);
  const stamp = localDateStamp();
  // 112-클로드B R4: UTF-16 단위 slice는 이모지 서로게이트 페어를 반으로 자를 수 있어 코드 포인트 단위로 절단한다.
  let base = Array.from((firstLine ?? `repaginate-${stamp}`).normalize('NFC'))
    .slice(0, 50)
    .join('')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/^[.\-\s]+|[.\-\s]+$/g, '');
  if (!base) base = `repaginate-${stamp}`;
  if (RESERVED_WIN_RE.test(base)) base = `doc-${base}`;
  return `${base}-${preset}.pdf`;
}

/**
 * 180-Muse M-4 P-A2 · 151-클로드B P-B3:
 * 3단 PDF 저장 폴백 — (1) 모바일/인앱 Web Share API canShare({ files }) (2) iOS 새 탭 열기 (3) <a download>
 */
export async function exportPdfWithFallback(
  pdfBytes: Uint8Array,
  filename: string,
  env: MobileEnv,
  deps: {
    nav?: {
      canShare?: (data: { files?: File[] }) => boolean;
      share?: (data: { files?: File[]; title?: string }) => Promise<void>;
    };
    openWindow?: (url: string) => void;
    downloadLink?: (url: string, filename: string) => void;
  } = {},
): Promise<PdfExportOutcome> {
  const blob = new Blob([pdfBytes as BlobPart], { type: 'application/pdf' });
  const nav = deps.nav ?? (typeof navigator !== 'undefined' ? navigator : undefined);

  if ((env.isInAppBrowser || env.isIOS) && typeof File === 'function' && nav?.canShare && nav?.share) {
    try {
      const file = new File([blob], filename, { type: 'application/pdf' });
      if (nav.canShare({ files: [file] })) {
        await nav.share({ files: [file], title: filename });
        return 'web_share';
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      // 공유 미지원·실패 시 다음 단계 폴백으로 진행
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    if (env.isIOS) {
      if (deps.openWindow) {
        deps.openWindow(url);
      } else {
        window.open(url, '_blank', 'noopener');
      }
      return 'window_open';
    }
    if (deps.downloadLink) {
      deps.downloadLink(url, filename);
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    return 'download';
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

export function triggerPdfExport(pdfBytes: Uint8Array, filename: string, env: MobileEnv): void {
  void exportPdfWithFallback(pdfBytes, filename, env);
}
