import type { PresetId } from './rpage-io';

export interface MobileEnv {
  isInAppBrowser: boolean;
  isIOS: boolean;
}

const RESERVED_WIN_RE = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;

export function detectMobileEnv(ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''): MobileEnv {
  const isInAppBrowser = /Instagram|FBAN|FBAV|KAKAOTALK|Line\/|NAVER/i.test(ua);
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (ua.includes('Macintosh') && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1);
  return { isInAppBrowser, isIOS };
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

export function triggerPdfExport(pdfBytes: Uint8Array, filename: string, env: MobileEnv): void {
  // TS 5.9 lib의 Uint8Array<ArrayBufferLike> ↔ BlobPart(ArrayBufferView<ArrayBuffer>) 제네릭 정합 캐스트
  const blob = new Blob([pdfBytes as BlobPart], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  if (env.isIOS) {
    window.open(url, '_blank', 'noopener');
  } else {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
