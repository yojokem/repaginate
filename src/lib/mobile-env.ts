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

export function buildPdfFilename(markdown: string, preset: PresetId): string {
  const firstLine = markdown
    .split('\n')
    .map((l) => l.replace(/^#+\s*/, '').trim())
    .find((l) => l.length > 0);
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  let base = (firstLine ?? `repaginate-${stamp}`)
    .normalize('NFC')
    .slice(0, 50)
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
