import { describe, it, expect } from 'vitest';
import { PRO_MODAL_COPY } from '../../src/ui/pro-modal';

// 0082: 848-Muse §2·§3 모달 카피 정본 (850 §5-2)
describe('0082 Pro 모달 카피 848 정본', () => {
  const all = (l: 'ko' | 'en') =>
    [PRO_MODAL_COPY[l].title, PRO_MODAL_COPY[l].cta, ...PRO_MODAL_COPY[l].bullets].join('\n');

  it('KR 제목·CTA가 848 §2 정본', () => {
    expect(PRO_MODAL_COPY.ko.title).toBe('편집은 무료, Pro는 시간을 아낍니다');
    expect(PRO_MODAL_COPY.ko.cta).toBe('Pro로 완성하기 · $29');
  });

  it('EN 제목·CTA가 848 §3 정본', () => {
    expect(PRO_MODAL_COPY.en.title).toBe('Editing is free. Pro saves you time.');
    expect(PRO_MODAL_COPY.en.cta).toBe('Finish with Pro · $29');
  });

  it('출시 전 현재형·구 문구 0건, 내부 판형 id 노출 0건', () => {
    for (const l of ['ko', 'en'] as const) {
      const t = all(l);
      expect(t).not.toMatch(/제공합니다|순차 제공|템플릿 팩|template packs/i);
      expect(t).not.toMatch(/\bacademic\b|\bbook\b|\bhandout\b/);
      expect(t).not.toMatch(/할인|얼리버드|discount|early.?bird|—|–/i);
    }
  });

  it('무료 표기 고지·구독 아님·환불·원문 처리 줄 유지', () => {
    expect(all('ko')).toContain('"Typeset with Repaginate"');
    expect(all('en')).toContain('"Typeset with Repaginate"');
    expect(all('ko')).toContain('구독이 아닙니다');
    expect(all('ko')).toContain('14일 이내');
    expect(all('en')).toContain('Your text is processed in your browser and is not uploaded.');
  });

  it('0175b 고정 날짜·"100%" 0건 (1206-피클 §5)', () => {
    for (const l of ['ko', 'en'] as const) {
      const t = all(l);
      expect(t).not.toMatch(/\d{1,2}월\s*\d{1,2}일|\d{1,2}\/\d{1,2}|January|February|March|\b20\d\d\b/);
      expect(t).not.toContain('100%');
    }
    expect(PRO_MODAL_COPY.ko.bullets[1]).toContain('출시 시 논문·전자책·핸드아웃 고급 판형 3종');
  });

  it('편집 기능을 Pro로 잠그는 문구 0건', () => {
    expect(all('ko')).not.toMatch(/(여백|글자|머리글|바닥글|쪽번호|각주|캡션)[^.\n]*(Pro|프로)[^.\n]*(만|잠금)/);
  });
});
