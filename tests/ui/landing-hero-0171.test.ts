import { describe, expect, it } from 'vitest';
import { readFileSync, statSync } from 'node:fs';
import { HERO_PREVIEW_SRC, HERO_PREVIEW_SRC_2X, LANDING_COPY_V1_1 } from '../../src/ui/landing';

// 0171(가칭) 1169 · 1173 §2-3: 2열 히어로 + 실제 조판 엔진 산출 A4 2단 미리보기 + 주 CTA 하나
const css = readFileSync(new URL('../../src/ui/styles.css', import.meta.url), 'utf8');
const landing = readFileSync(new URL('../../src/ui/landing.ts', import.meta.url), 'utf8');
const block = (sel: string) => {
  const i = css.indexOf(`${sel} {`);
  expect(i).toBeGreaterThan(-1);
  return css.slice(i, css.indexOf('}', i));
};

describe('0171 랜딩 2열 히어로 실물 미리보기', () => {
  it('미리보기는 엔진 산출 PNG 1x(360×510)·2x(720×1019), 각 250 KB 미만', () => {
    const size = (rel: string) => {
      const b = readFileSync(new URL(`../../public${rel}`, import.meta.url));
      expect(b.subarray(1, 4).toString('latin1')).toBe('PNG');
      expect(statSync(new URL(`../../public${rel}`, import.meta.url)).size).toBeLessThan(250_000);
      return [b.readUInt32BE(16), b.readUInt32BE(20)];
    };
    expect(size(HERO_PREVIEW_SRC)).toEqual([360, 510]);
    expect(size(HERO_PREVIEW_SRC_2X)).toEqual([720, 1019]);
    expect(landing).toContain('previewImg.srcset = `${HERO_PREVIEW_SRC} 1x, ${HERO_PREVIEW_SRC_2X} 2x`;');
  });
  it('생성기는 실제 조판 경로(markdownToTypst + 2col 프리앰블)를 쓴다', () => {
    const gen = readFileSync(new URL('../../scripts/landing/render-hero.ts', import.meta.url), 'utf8');
    expect(gen).toContain("buildTypstPreamble('2col', false)");
    expect(gen).toContain('markdownToTypst(md)');
    expect(gen).toContain("execFileSync('pdftoppm'");
  });
  it('히어로는 2열 그리드, 좁은 화면에서는 1열로 쌓인다 · 그림자 0', () => {
    expect(block('.rp-landing-hero')).toContain('grid-template-columns: minmax(0, 1fr) minmax(260px, 360px);');
    expect(css).toContain('.rp-landing-hero { grid-template-columns: minmax(0, 1fr); }');
    expect(block('.rp-landing-preview img')).toContain('border: 1px solid var(--rule);');
    expect(css).not.toMatch(/box-shadow\s*:/i);
  });
  it('미리보기는 링크·버튼이 없고 주 CTA는 히어로에 하나뿐', () => {
    const heroSrc = landing.slice(landing.indexOf("hero.id = 'hero'"), landing.indexOf('// 3) 작동 방식'));
    expect(heroSrc.match(/createElement\('a'\)/g)?.length).toBe(1);
    expect(heroSrc).not.toMatch(/createElement\('button'\)/);
    expect(LANDING_COPY_V1_1.ko.heroPreviewAlt).toContain('A4 2단');
    expect(LANDING_COPY_V1_1.ko.heroPreviewCaption).toContain('실제 결과물');
  });
});
