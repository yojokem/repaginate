import { describe, expect, it } from 'vitest';
import { DICTIONARIES, LOCALES, resolveLocale, t } from '../../src/i18n';

const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

describe('축7 i18n 딕셔너리', () => {
  it('세 언어의 키·자리표시자가 같고 빈 값이 없다', () => {
    const keys = Object.keys(DICTIONARIES.ko).sort();
    for (const l of LOCALES) {
      expect(Object.keys(DICTIONARIES[l]).sort()).toEqual(keys);
      for (const k of keys as (keyof typeof DICTIONARIES.ko)[]) {
        expect(DICTIONARIES[l][k].trim()).not.toBe('');
        expect(vars(DICTIONARIES[l][k])).toEqual(vars(DICTIONARIES.ko[k]));
      }
    }
  });
  it('우선순위는 수동 > 브라우저 > ko', () => {
    expect(resolveLocale('ja', ['en-US'])).toBe('ja');
    expect(resolveLocale(null, ['fr-FR', 'en-GB'])).toBe('en');
    expect(resolveLocale('xx', ['fr'])).toBe('ko');
  });
  it('t()는 값을 끼우고 없는 값은 그대로 둔다', () => {
    expect(t('en', 'chars', { count: 3 })).toBe('3 characters');
    expect(t('ko', 'chars')).toBe('{count}자');
  });
});
