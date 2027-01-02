// 축7 (ARCHITECTURE-v2 §8): 딕셔너리·t()·언어 결정. 화면 연결은 아직 없다(미배선).
import { en } from './en';
import { ja } from './ja';
import { ko, type MessageKey, type Messages } from './ko';

export const LOCALES = ['ko', 'en', 'ja'] as const;
export type Locale = (typeof LOCALES)[number];
export const LOCALE_NAMES: Record<Locale, string> = { ko: '한국어', en: 'English', ja: '日本語' };
export const LOCALE_STORAGE_KEY = 'rp-locale';
export const DICTIONARIES: Record<Locale, Messages> = { ko, en, ja };
export type { MessageKey };

function toLocale(value: string | null | undefined): Locale | null {
  const base = value?.toLowerCase().split('-')[0];
  return LOCALES.find((l) => l === base) ?? null;
}

/** 우선순위: 수동 선택 > 브라우저 언어 목록 > ko. */
export function resolveLocale(stored: string | null | undefined, languages: readonly string[] = []): Locale {
  const manual = toLocale(stored);
  if (manual) return manual;
  for (const lang of languages) {
    const found = toLocale(lang);
    if (found) return found;
  }
  return 'ko';
}

export function t(locale: Locale, key: MessageKey, vars: Record<string, string | number> = {}): string {
  return DICTIONARIES[locale][key].replace(/\{(\w+)\}/g, (raw, name: string) => (Object.hasOwn(vars, name) ? String(vars[name]) : raw));
}
