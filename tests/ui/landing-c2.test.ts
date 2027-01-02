import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  buildAppHrefWithSource,
  EDITORIAL_TOKENS,
  LANDING_COPY_V1_1,
  resolveInitialAppView,
} from '../../src/ui/landing';

function walkFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walkFiles(full) : [full];
  });
}

function srgbChannelLuminance(c8: number): number {
  const s = c8 / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return 0.2126 * srgbChannelLuminance(r) + 0.7152 * srgbChannelLuminance(g) + 0.0722 * srgbChannelLuminance(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

describe('AC-3 (237-피클 · 238-Muse) — C-2 장서표 판면 R 로고 · 파비콘 · OG 자산 전수 검증', () => {
  it('1. public/ 내 모든 SVG가 <text> 0 · 스크립트/외부참조 0 · C-1 점(circle) 0 · accent 색 0 · aria-label="Repaginate"를 충족한다', () => {
    const pubDir = new URL('../../public', import.meta.url).pathname;
    const svgs = walkFiles(pubDir).filter((f) => f.endsWith('.svg'));
    expect(svgs.length).toBe(6);

    for (const svgPath of svgs) {
      const content = readFileSync(svgPath, 'utf8');
      expect(content).not.toMatch(/<text\b/i);
      expect(content).not.toMatch(/<script\b|on\w+\s*=/i);
      expect(content).not.toMatch(/<circle\b/i);
      expect(content).not.toMatch(/#7a2e2e|#c46a5a|#8a2f18/i);
      expect(content).toContain('role="img"');
      expect(content).toContain('aria-label="Repaginate"');
    }

    // 16px 파비콘은 미세 룰 생략 + crispEdges 적용 (237 §3 클로드B ②)
    const fav16 = readFileSync(join(pubDir, 'favicon-16.svg'), 'utf8');
    expect(fav16).toContain('shape-rendering="crispEdges"');
    expect(fav16).not.toContain('stroke=');

    // 32px 파비콘은 인쇄 룰 포함
    const fav32 = readFileSync(join(pubDir, 'favicon-32.svg'), 'utf8');
    expect(fav32).toContain('stroke="#FAF8F3"');
  });

  it('2. 필수 PNG 아이콘(16·32·180·512) 및 C-2 OG 카드(1200×630)가 모두 존재하고 각 파일이 25 MiB 미만이다', () => {
    const pubDir = new URL('../../public', import.meta.url).pathname;
    for (const rel of [
      'icon-16.png',
      'icon-32.png',
      'icon-180.png',
      'icon-512.png',
      'og-card.png',
      'brand/Repaginate-mark-C2.svg',
      'brand/Repaginate-mark-C2-light.svg',
      'brand/Repaginate-lockup-C2-light.svg',
      'brand/Repaginate-lockup-C2-dark.svg',
    ]) {
      const p = join(pubDir, rel);
      expect(existsSync(p)).toBe(true);
      const size = statSync(p).size;
      expect(size).toBeGreaterThan(200);
      expect(size).toBeLessThan(25 * 1024 * 1024);
    }

    // PNG 헤더에서 og-card.png 해상도 1200x630 검증
    const ogBuf = readFileSync(join(pubDir, 'og-card.png'));
    expect(ogBuf[0]).toBe(0x89);
    expect(ogBuf.readUInt32BE(16)).toBe(1200);
    expect(ogBuf.readUInt32BE(20)).toBe(630);
  });
});

describe('AC-3 (235-클로드 C-1) — 에디토리얼 컬러 토큰 WCAG 대비비 & styles.css 정합', () => {
  it('3. 라이트·다크 모든 텍스트/CTA 토큰 조합이 WCAG AA(4.5:1↑)를 통과하고 다크 --muted가 #A1A1AA이다 (0174 뉴트럴 교체)', () => {
    const { light, dark } = EDITORIAL_TOKENS;
    expect(dark.muted).toBe('#A1A1AA');
    expect(contrastRatio(light.ink, light.paper)).toBeGreaterThan(16);
    expect(contrastRatio(dark.ink, dark.paper)).toBeGreaterThan(17);
    expect(contrastRatio(light.muted, light.paper)).toBeGreaterThan(6.5);
    expect(contrastRatio(dark.muted, dark.paper)).toBeGreaterThan(7.0);
    expect(contrastRatio(light.accent, light.paper)).toBeGreaterThan(8.5);
    expect(contrastRatio(dark.accent, dark.paper)).toBeGreaterThan(4.5);
    expect(contrastRatio(light.onAccent, light.accent)).toBeGreaterThan(8.5);
    expect(contrastRatio(dark.onAccent, dark.accent)).toBeGreaterThan(4.5);

    const css = readFileSync(new URL('../../src/ui/styles.css', import.meta.url), 'utf8');
    for (const token of ['--paper', '--ink', '--muted', '--accent', '--on-accent', '--rule']) {
      expect(css).toContain(token);
    }
    expect(css).toContain('#FAFAFA');
    expect(css).toContain('#111113');
    expect(css).toContain('#A1A1AA');
    expect(css).toContain('#1E3A8A');
    expect(css).toContain('#7C9CFF');
    // 182 §5 금지 7: 그라데이션·그림자 0
    expect(css).not.toMatch(/linear-gradient|radial-gradient|box-shadow\s*:/i);
  });
});

describe('AC-3 (182 · 231 · 235 C-1-4 · #476) — 랜딩 카피 v1.1 · 과장 0 · 필수 푸터 · 라우팅', () => {
  it('4. 랜딩 카피 정본 v1.1이 Repaginate 대문자 R 통일 · 금지어 0 · 미탑재 "출시 예정" 전용 · #476 푸터 필수 4종+1을 충족한다', () => {
    const koBlob = JSON.stringify(LANDING_COPY_V1_1.ko);
    const enBlob = JSON.stringify(LANDING_COPY_V1_1.en);
    const combined = `${koBlob}\n${enBlob}`;

    expect(combined).not.toMatch(/1초|100%|최초|유일|1위|최고|무제한|완벽|지원 중|제공 중|—|\bclean\b|\bproper\b/i);
    // 478-피클 기준 B·D: 단독 변환 소구·내부 전략어·철회 문구 공개 카피 0
    expect(combined).not.toMatch(/무료로 바로 변환|변환기|HWP를 PDF로|오피스 없이 변환|흩어진 원고|통합 구성 문서 편집기|\bconverter\b|filee/i);
    expect(LANDING_COPY_V1_1.ko.cta).toBe('무료로 바로 조판하기');
    // 485-피클 · LOW-484-2: EN 헤드라인(pageTitle·heroTitle·cta)에 "convert to PDF"·"convert" 단독 소구 0
    const enHeadline = [LANDING_COPY_V1_1.en.pageTitle, LANDING_COPY_V1_1.en.heroTitle, LANDING_COPY_V1_1.en.cta].join('\n');
    expect(enHeadline).not.toMatch(/convert to PDF|\bconvert\b/i);
    expect(enBlob).not.toMatch(/convert to PDF/i);
    expect(LANDING_COPY_V1_1.en.heroBody.startsWith('Repaginate is an editor that re-lays out pasted text as a print-ready document.')).toBe(true);
    expect(LANDING_COPY_V1_1.en.roadmapUpcoming[0]).toBe('Bring in Hangul and PowerPoint drafts and re-lay them out');
    expect(LANDING_COPY_V1_1.ko.navOpenApp).toBe('편집기 열기');
    expect(LANDING_COPY_V1_1.ko.heroBody.startsWith('붙여 넣은 원고를 인쇄할 수 있는 문서로 다시 짜는 편집기입니다.')).toBe(true);
    // 소문자 repaginate는 도메인/이메일에만 등장해야 함
    const strippedDomains = combined.replace(/support@repaginate\.app|repaginate\.app/g, '');
    expect(strippedDomains).not.toContain('repaginate');
    expect(strippedDomains).toContain('Repaginate');

    // #pricing 0074 (737 §5-6 · 748 §5-4 · 769-Muse): v0.1 공개 랜딩에 가격·구매·날짜 미노출
    expect(LANDING_COPY_V1_1.ko.pricingNotice).toBe('지금은 무료로 조판하고 PDF로 저장할 수 있어요.');
    const pricedCopy = [
      LANDING_COPY_V1_1.ko.pricingFreeTitle,
      LANDING_COPY_V1_1.ko.pricingFreeDetail,
      LANDING_COPY_V1_1.en.pricingFree,
      LANDING_COPY_V1_1.ko.pricingNotice,
      LANDING_COPY_V1_1.ko.pricingProTitle,
      LANDING_COPY_V1_1.ko.pricingProDetail,
      LANDING_COPY_V1_1.ko.pricingProCta,
      LANDING_COPY_V1_1.ko.roadmapStatus,
      LANDING_COPY_V1_1.en.pricingNotice,
      LANDING_COPY_V1_1.en.pricingPro,
      LANDING_COPY_V1_1.en.roadmapStatus,
    ].join('\n');
    expect(pricedCopy).not.toMatch(/\$|\d+월|\d+일|구매|결제|\b(Jan|Dec)\b|\bv0\.\d|one-time/);

    // #roadmap 미탑재 포맷은 "출시 예정" 배지 전용
    expect(LANDING_COPY_V1_1.ko.roadmapBadge).toBe('출시 예정');
    expect(LANDING_COPY_V1_1.ko.roadmapUpcoming).toHaveLength(3);
    expect(LANDING_COPY_V1_1.en.roadmapUpcoming).toHaveLength(3);

    // #476 필수 4종 + 라이선스 순서 및 링크 검증
    expect(LANDING_COPY_V1_1.ko.footerLinks.map((l) => l.href)).toEqual([
      '/terms.html',
      '/privacy.html',
      '/terms.html#refund',
      'mailto:support@repaginate.app',
      '/licenses.html',
    ]);
  });

  it('5. 라우팅 분기: / 는 랜딩, /app 은 편집기, /?checkout_id=·/?sample=·/?preset= 는 checkout_id 제거 후 /app 호환 전환 (186 B-2 · 187 §3)', () => {
    expect(resolveInitialAppView('/', '')).toEqual({ view: 'landing', replaceUrl: null });
    expect(resolveInitialAppView('/', '?src=reddit')).toEqual({ view: 'landing', replaceUrl: null });
    expect(resolveInitialAppView('/app', '')).toEqual({ view: 'app', replaceUrl: null });

    // Polar Success URL이 루트(/?checkout_id=...)로 들어와도 ID를 즉시 제거하고 /app으로 넘김
    const checkoutRoot = resolveInitialAppView('/', '?checkout_id=chk_secret_999&src=reddit');
    expect(checkoutRoot).toEqual({ view: 'app', replaceUrl: '/app?src=reddit' });
    expect(checkoutRoot.replaceUrl ?? '').not.toContain('checkout_id');

    const checkoutApp = resolveInitialAppView('/app', '?checkout_id=chk_secret_999');
    expect(checkoutApp).toEqual({ view: 'app', replaceUrl: '/app' });

    // 기존 루트 샘플 프리필 링크(/?preset=2col&sample=cheatsheet&src=reels) 호환 전환
    expect(resolveInitialAppView('/', '?preset=2col&sample=cheatsheet&src=reels')).toEqual({
      view: 'app',
      replaceUrl: '/app?preset=2col&sample=cheatsheet&src=reels',
    });

    expect(buildAppHrefWithSource({ preset: 'report', sample: 'report' }, 'dm')).toBe(
      '/app?preset=report&sample=report&src=dm',
    );
    expect(buildAppHrefWithSource({}, 'direct')).toBe('/app');
  });
});
