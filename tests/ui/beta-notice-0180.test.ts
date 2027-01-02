import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  BETA_COPY,
  createAppBetaBadge,
  createBetaProGateNote,
  createLandingBetaNotice,
  isBetaOpen,
  resolvePricingFreeDetail,
} from '../../src/ui/beta-notice';
import { LANDING_COPY_V1_1 } from '../../src/ui/landing';
import { resolveFeatureGate } from '../../src/ui/pro-modal';

// 0180 (1225-Muse L8): 확정 카피 일치 · 스위치로만 켜고 꺼짐 · 금지어 0
const app = readFileSync('src/ui/app.ts', 'utf8');
const landing = readFileSync('src/ui/landing.ts', 'utf8');
const css = readFileSync('src/ui/styles.css', 'utf8');

const g = globalThis as { document?: unknown };
const before = g.document;
beforeEach(() => {
  g.document = {
    createElement: (tagName: string) => {
      const attrs: Record<string, string> = {};
      return { tagName, attrs, dataset: {}, setAttribute: (k: string, v: string) => void (attrs[k] = v) };
    },
  };
});
afterEach(() => {
  g.document = before;
});
type Fake = { textContent: string; title?: string; attrs: Record<string, string> };
const fakes = (els: HTMLElement[]) => els as unknown as Fake[];

describe('0180 베타 카피', () => {
  it('1. 확정 문자열 5종 × ko·en이 1225 §1과 글자까지 같다', () => {
    expect(BETA_COPY.ko).toEqual({
      betaBadge: '베타 기간 무료',
      betaSub: '편집은 언제나 무료예요. 베타 기간에는 Pro 기능까지 무료예요.',
      betaAppNote: '베타 기간에는 Pro 기능까지 무료예요. 편집은 언제나 무료예요.',
      betaProGate: '베타 기간 무료로 열려 있어요',
      pricingFreeDetail: '베타 기간에는 Pro 기능까지 무료라 PDF 하단 표기도 빠져요',
    });
    expect(BETA_COPY.en).toEqual({
      betaBadge: 'Free during beta',
      betaSub: 'Editing is always free. During beta, Pro features are free too.',
      betaAppNote: 'Pro features are free during beta. Editing is always free.',
      betaProGate: 'Open free during beta',
      pricingFreeDetail: 'During beta, Pro features are free too, so PDFs carry no footer mark',
    });
  });

  it('2. 금지어 0(가격·결제·할인·기한·동기화)', () => {
    expect(JSON.stringify(BETA_COPY)).not.toMatch(/\$|29|결제|구매|할인|얼리버드|종료일|\d+월|\d+일|동기화|까지만/);
  });

  it('3. 켜짐: 배지·한 줄·앱 배지·진입점 표기', () => {
    expect(fakes(createLandingBetaNotice(true)).map((e) => e.textContent)).toEqual([BETA_COPY.ko.betaBadge, BETA_COPY.ko.betaSub]);
    const [badge] = fakes(createAppBetaBadge(true));
    expect(badge.textContent).toBe(BETA_COPY.ko.betaBadge);
    expect(badge.title).toBe(BETA_COPY.ko.betaAppNote);
    expect(badge.attrs['aria-label']).toBe(BETA_COPY.ko.betaAppNote);
    expect(fakes(createBetaProGateNote(true))[0].textContent).toBe(BETA_COPY.ko.betaProGate);
  });

  it('4. 꺼짐: 만들어지는 요소 0 · 요금제는 기존 문구', () => {
    expect(createLandingBetaNotice(false)).toHaveLength(0);
    expect(createAppBetaBadge(false)).toHaveLength(0);
    expect(createBetaProGateNote(false)).toHaveLength(0);
    const standard = LANDING_COPY_V1_1.ko.pricingFreeDetail;
    expect(standard).toContain('PDF 하단에 작은 Repaginate 표기');
    expect(resolvePricingFreeDetail(standard, false)).toBe(standard);
    expect(resolvePricingFreeDetail(standard, true)).toBe(BETA_COPY.ko.pricingFreeDetail);
  });

  it('5. 기본값은 게이트에서 읽고, 화면 코드는 모듈만 거친다', () => {
    expect(isBetaOpen()).toBe(resolveFeatureGate(false, false).isPro);
    expect(landing).toContain('ctaRow.before(...createLandingBetaNotice());');
    expect(landing).toContain('resolvePricingFreeDetail(copy.pricingFreeDetail)');
    expect(app.match(/createAppBetaBadge\(\)/g)).toHaveLength(1);
    expect(app.match(/createBetaProGateNote\(\)/g)).toHaveLength(3);
    for (const src of [app, landing]) expect(src).not.toMatch(/베타 기간/);
  });

  it('6. 배지 색은 기존 변수만 쓴다', () => {
    const block = css.slice(css.indexOf('/* 0180'), css.indexOf('/* 0080 '));
    expect(block).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|background/i);
  });
});
