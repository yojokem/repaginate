import { normalizeSourceChannel, trackEvent, type SourceChannel } from '../lib/analytics';
import { resolvePrefillTarget } from '../lib/prefill';
import { ENABLE_PRO_UI, POLAR_PRO_CHECKOUT_URL } from './pro-modal';
import { BRAND_SOURCE_ATTR, brandSourceMedia, getThemeController } from '../lib/theme';
import { createThemeToggle } from './theme-toggle';
import { createLandingBetaNotice, resolvePricingFreeDetail } from './beta-notice';

/** 235-클로드 C-1-1 · 237-피클 확정 에디토리얼 컬러 토큰 정본 */
export const EDITORIAL_TOKENS = Object.freeze({
  light: Object.freeze({
    paper: '#FAFAFA',
    ink: '#111113',
    muted: '#4A4A52',
    accent: '#1E3A8A',
    onAccent: '#FAFAFA',
    rule: '#E3E3E6',
  }),
  dark: Object.freeze({
    paper: '#111113',
    ink: '#FAFAFA',
    muted: '#A1A1AA',
    accent: '#7C9CFF',
    onAccent: '#111113',
    rule: '#2C2C31',
  }),
});

/** 235-클로드 C-1-4 · 237-피클 확정 랜딩 카피 정본 v1.1 (과장 0 · 미탑재 포맷 "출시 예정"만 · 푸터 필수 4종+1) */
export const LANDING_COPY_V1_1 = Object.freeze({
  ko: Object.freeze({
    pageTitle: 'Repaginate · 붙여 넣은 글을 A4 2단 PDF로',
    heroTitle: '붙여 넣은 글이 인쇄할 수 있는 A4\u00A0문서가 됩니다',
    heroBody:
      '붙여 넣은 원고를 인쇄할 수 있는 문서로 다시 짜는 편집기입니다. 노션이나 메모 앱에서 복사한 내용을 붙여 넣으면 2단 요약, 개조식, 보고서 형식의 PDF로 다시 짜 줍니다. 설치도 로그인도 없고, 원문은 브라우저 안에서 처리합니다.',
    cta: '무료로 바로 조판하기',
    ctaNote: '가입 없이, 붙여넣으면 쪽 나눔부터 바로 볼 수 있어요.',
    trustLine: '원문은 브라우저 안에서만 처리하고 서버로 보내지 않습니다.',
    heroPreviewAlt: 'Repaginate로 조판한 A4 2단 치트시트 한 쪽',
    heroPreviewCaption: '붙여 넣은 원고를 Repaginate가 2단 A4로 짠 실제 결과물',
    howTitle: '작동 방식',
    howBody:
      '글을 붙여 넣으면 제목과 목록 구조를 읽어 형식에 맞게 나누고, 미리보기에서 확인한 뒤 PDF로 저장합니다.',
    examplesTitle: '예문으로 바로 보기',
    examples: Object.freeze([
      Object.freeze({
        label: '한 장 요약 예문 열기',
        desc: '2단 요약 형식',
        preset: '2col',
        sample: 'cheatsheet',
      }),
      Object.freeze({
        label: '회의록 예문 열기',
        desc: '2단 요약 형식',
        preset: '2col',
        sample: 'minutes',
      }),
      Object.freeze({
        label: '보고서 예문 열기',
        desc: 'A4 보고서 형식',
        preset: 'report',
        sample: 'report',
      }),
    ]),
    pricingTitle: '요금제',
    pricingNotice: '지금은 무료로 조판하고 PDF로 저장할 수 있어요.',
    pricingFreeTitle: '무료',
    pricingFreeDetail: '모든 기본 형식 · 개인·상업 이용 가능 · PDF 하단에 작은 Repaginate 표기',
    pricingProTitle: '바로 시작하기',
    pricingProDetail: '가입 없이 브라우저에서 바로 조판하고 PDF로 저장할 수 있어요.',
    pricingProCta: '편집기 열기',
    roadmapTitle: '로드맵',
    roadmapStatus: '새 기능은 준비되는 대로 이 페이지에서 알려 드릴게요.',
    roadmapBadge: '출시 예정',
    roadmapUpcoming: Object.freeze([
      '한글·파워포인트 원고를 불러와 다시 구성하기',
      '마인드맵 내보내기',
      '클라우드 동기화',
    ]),
    navOpenApp: '편집기 열기',
    navPricing: '요금제',
    navRoadmap: '로드맵',
    navSupport: '지원',
    footerLinks: Object.freeze([
      Object.freeze({ label: '이용약관', href: '/terms.html' }),
      Object.freeze({ label: '개인정보처리방침', href: '/privacy.html' }),
      Object.freeze({ label: '환불 안내', href: '/terms.html#refund' }),
      Object.freeze({ label: '문의 support@repaginate.app', href: 'mailto:support@repaginate.app' }),
      Object.freeze({ label: '라이선스', href: '/licenses.html' }),
    ]),
  }),
  en: Object.freeze({
    pageTitle: 'Repaginate · Paste your notes, get an A4 PDF',
    heroTitle: 'Paste your notes. Print them on A4.',
    heroBody:
      'Repaginate is an editor that re-lays out pasted text as a print-ready document. It lays out text pasted from Notion or any notes app as a two-column summary, a bullet brief, or a report PDF. No install, no sign-in, and your text is processed in your browser.',
    cta: 'Try it free',
    trustLine: 'No account needed. Your text is not uploaded.',
    howBody: 'Paste, let it read your headings and lists, check the preview, then save the PDF.',
    pricingNotice: 'Typesetting and PDF saving are free right now.',
    pricingFree: 'Free · All basic layouts · Personal and commercial use · Small Repaginate mark in the PDF footer',
    pricingPro: 'Start free · No sign-up. Typeset in your browser and save as PDF.',
    roadmapStatus: 'We will announce new features on this page when they are ready.',
    roadmapUpcoming: Object.freeze([
      'Bring in Hangul and PowerPoint drafts and re-lay them out',
      'Mind map export',
      'Cloud sync',
    ]),
  }),
});

/** 0171(가칭): 랜딩 히어로 실물 미리보기(엔진 산출 PDF를 1x·2x PNG로, 같은 출처 · CSP img-src 'self') */
export const HERO_PREVIEW_SRC = '/landing/hero-2col.png';
export const HERO_PREVIEW_SRC_2X = '/landing/hero-2col@2x.png';

export interface RouteDecision {
  view: 'landing' | 'app' | 'ops';
  /** checkout_id 즉시 제거 또는 루트 프리필 쿼리의 /app 호환 이전을 위한 URL 대체 경로 */
  replaceUrl: string | null;
}

function buildCleanAppSearch(search: string): string {
  const prefill = resolvePrefillTarget(search);
  const params = new URLSearchParams();
  if (prefill.preset) params.set('preset', prefill.preset);
  if (prefill.sampleDoc) params.set('sample', prefill.sampleDoc.slug);
  if (prefill.src !== 'direct') params.set('src', prefill.src);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

/**
 * 186-클로드 B-2 걸리는 점 1~3 · 187-클로드B §3:
 * - `/app` 진입은 조판 워크스페이스 직행(checkout_id 즉시 제거)
 * - `/` 루트에 `?checkout_id=...` (Polar Success URL) 또는 `?sample=...` / `?preset=...` (기존 프리필 링크)가
 *   들어오면 checkout_id를 제거하고 `/app`으로 호환 전환(설정 변경 0 · Referrer 누출 0)
 * - 그 외 `/` 루트 방문은 C-2 에디토리얼 랜딩 페이지 표시
 */
export function resolveInitialAppView(pathname: string, search: string): RouteDecision {
  const normalizedPath = pathname.replace(/\/+$/, '') || '/';
  const prefill = resolvePrefillTarget(search);

  // 1215 §4: 운영자 관리 페이지. 어디에도 링크하지 않으며 접근은 서버 운영자 키로 잠근다.
  if (normalizedPath === '/ops') {
    return { view: 'ops', replaceUrl: null };
  }

  if (normalizedPath === '/app') {
    if (prefill.hasCheckoutId) {
      return {
        view: 'app',
        replaceUrl: `/app${buildCleanAppSearch(search)}`,
      };
    }
    return { view: 'app', replaceUrl: null };
  }

  if (prefill.hasCheckoutId || prefill.sampleDoc !== null || prefill.preset !== null) {
    return {
      view: 'app',
      replaceUrl: `/app${buildCleanAppSearch(search)}`,
    };
  }

  return { view: 'landing', replaceUrl: null };
}

export function buildAppHrefWithSource(
  baseQuery: Record<string, string>,
  src: SourceChannel,
): string {
  const params = new URLSearchParams(baseQuery);
  if (src !== 'direct') {
    params.set('src', src);
  }
  const qs = params.toString();
  return qs ? `/app?${qs}` : '/app';
}

export interface LandingMountOptions {
  onNavigateApp?: (href: string) => void;
  enableProUi?: boolean;
}

export function mountRepaginateLanding(
  root: HTMLElement,
  options: LandingMountOptions = {},
): () => void {
  const copy = LANDING_COPY_V1_1.ko;
  const search = typeof location !== 'undefined' ? location.search : '';
  const srcParam = (() => {
    try {
      return normalizeSourceChannel(new URLSearchParams(search).get('src'));
    } catch {
      return 'direct' as SourceChannel;
    }
  })();
  const showProCheckoutCta = options.enableProUi ?? ENABLE_PRO_UI;

  root.replaceChildren();

  const wrap = document.createElement('div');
  wrap.className = 'rp-landing';
  wrap.dataset.testid = 'editorial-landing';

  const bindAppNavigation = (anchor: HTMLAnchorElement, targetHref: string) => {
    anchor.href = targetHref;
    anchor.addEventListener('click', (e) => {
      if (
        !options.onNavigateApp ||
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }
      e.preventDefault();
      options.onNavigateApp(targetHref);
    });
  };

  // 1) 상단 네비게이션 (#top — C-2 단색 잠금형 로고 · 편집기 열기 · 요금제 · 로드맵 · 지원)
  const nav = document.createElement('header');
  nav.id = 'top';
  nav.className = 'rp-landing-nav';

  const logoLink = document.createElement('a');
  logoLink.href = '/';
  logoLink.className = 'rp-landing-logo';
  logoLink.setAttribute('aria-label', 'Repaginate');

  const picture = document.createElement('picture');
  const darkSource = document.createElement('source');
  darkSource.srcset = '/brand/Repaginate-lockup-C2-dark.svg';
  darkSource.media = brandSourceMedia(getThemeController().mode()); // 0044 LOW-557-1: 생성 시점부터 저장 모드
  darkSource.setAttribute(BRAND_SOURCE_ATTR, ''); // 0043 554 조건 5: 랜딩도 저장 테마로 마크 교체
  const lightImg = document.createElement('img');
  lightImg.src = '/brand/Repaginate-lockup-C2-light.svg';
  lightImg.alt = 'Repaginate';
  lightImg.width = 152;
  lightImg.height = 38;
  picture.append(darkSource, lightImg);
  logoLink.appendChild(picture);

  const navLinks = document.createElement('nav');
  navLinks.className = 'rp-landing-nav-links';
  navLinks.setAttribute('aria-label', '주요 메뉴');

  const openAppNav = document.createElement('a');
  openAppNav.textContent = copy.navOpenApp;
  bindAppNavigation(openAppNav, buildAppHrefWithSource({}, srcParam));

  const pricingNav = document.createElement('a');
  pricingNav.href = '#pricing';
  pricingNav.textContent = copy.navPricing;

  const roadmapNav = document.createElement('a');
  roadmapNav.href = '#roadmap';
  roadmapNav.textContent = copy.navRoadmap;

  const supportNav = document.createElement('a');
  supportNav.href = 'mailto:support@repaginate.app';
  supportNav.textContent = copy.navSupport;

  navLinks.append(openAppNav, pricingNav, roadmapNav, supportNav);
  // 0043 554 조건 5: 랜딩 헤더에도 같은 토글(링크 묶음 오른쪽 끝)
  const theme = getThemeController();
  const themeToggle = createThemeToggle(theme);
  navLinks.append(themeToggle.el);
  nav.append(logoLink, navLinks);

  // 2) 히어로 (#hero — 한 줄 가치 제안 · 설명 한 문단 · 무료 조판 CTA · 신뢰 한 줄)
  // 182 §5 준수: 가짜 HTML UI 목업 금지. 0171(가칭) 1173 §2-3: 실제 조판 엔진 산출물(실물 A4 2단)만 오른쪽에 둔다.
  // public/landing/hero-2col(@2x).png = scripts/landing/render-hero.ts(markdownToTypst + 2col 프리앰블 + typst.ts) 출력 그대로.
  const main = document.createElement('main');

  const hero = document.createElement('section');
  hero.id = 'hero';
  hero.className = 'rp-landing-hero';

  const h1 = document.createElement('h1');
  h1.textContent = copy.heroTitle;

  const lead = document.createElement('p');
  lead.className = 'rp-landing-lead';
  lead.textContent = copy.heroBody;

  const ctaRow = document.createElement('div');
  ctaRow.className = 'rp-landing-cta-row';
  const heroCta = document.createElement('a');
  heroCta.className = 'rp-landing-cta';
  heroCta.dataset.testid = 'landing-primary-cta';
  heroCta.textContent = copy.cta;
  bindAppNavigation(heroCta, buildAppHrefWithSource({}, srcParam));
  ctaRow.appendChild(heroCta);
  // 0076 · 766-Muse 1번: 주 CTA 바로 아래 마이크로카피(360px 2줄 이내)
  const ctaNote = document.createElement('p');
  ctaNote.className = 'rp-landing-cta-note';
  ctaNote.dataset.testid = 'landing-cta-note';
  ctaNote.textContent = copy.ctaNote;

  const trust = document.createElement('p');
  trust.className = 'rp-landing-trust';
  trust.textContent = copy.trustLine;

  hero.append(h1, lead, ctaRow, ctaNote, trust);
  ctaRow.before(...createLandingBetaNotice()); // 0180: 베타 배지·한 줄은 CTA 위

  // 0171(가칭) 1169: 2열 히어로 오른쪽 실물 미리보기(링크·버튼 0, 주 CTA는 왼쪽 하나뿐)
  const preview = document.createElement('figure');
  preview.className = 'rp-landing-preview';
  preview.dataset.testid = 'landing-hero-preview';
  const previewImg = document.createElement('img');
  previewImg.src = HERO_PREVIEW_SRC;
  previewImg.srcset = `${HERO_PREVIEW_SRC} 1x, ${HERO_PREVIEW_SRC_2X} 2x`;
  previewImg.alt = copy.heroPreviewAlt;
  previewImg.width = 360;
  previewImg.height = 510;
  previewImg.decoding = 'async';
  const previewCap = document.createElement('figcaption');
  previewCap.textContent = copy.heroPreviewCaption;
  preview.append(previewImg, previewCap);
  hero.appendChild(preview);

  // 3) 작동 방식 (#how — 3열 기능 카드 대신 한 문단 문장 · 182 §4 · 235 C-1-4)
  const how = document.createElement('section');
  how.id = 'how';
  how.className = 'rp-landing-section';
  const howH2 = document.createElement('h2');
  howH2.textContent = copy.howTitle;
  const howP = document.createElement('p');
  howP.textContent = copy.howBody;
  how.append(howH2, howP);

  // 4) 실제 사용 사례 3종 예문 프리필 (#examples · 한 장 요약 · 회의록 · 보고서)
  const examples = document.createElement('section');
  examples.id = 'examples';
  examples.className = 'rp-landing-section';
  const exH2 = document.createElement('h2');
  exH2.textContent = copy.examplesTitle;
  const exList = document.createElement('ul');
  exList.className = 'rp-landing-samples';

  for (const item of copy.examples) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.textContent = item.label;
    bindAppNavigation(
      a,
      buildAppHrefWithSource({ preset: item.preset, sample: item.sample }, srcParam),
    );
    const desc = document.createElement('span');
    desc.textContent = item.desc;
    li.append(a, desc);
    exList.appendChild(li);
  }
  examples.append(exH2, exList);

  // 5) 요금제 비교 (#pricing — 헤더 2px 상단선 + 1px --rule 행 구분 표 · 182 §5 · 235 C-1-4)
  const pricing = document.createElement('section');
  pricing.id = 'pricing';
  pricing.className = 'rp-landing-section';
  const prH2 = document.createElement('h2');
  prH2.textContent = copy.pricingTitle;
  const prNote = document.createElement('p');
  prNote.className = 'rp-landing-note';
  prNote.textContent = copy.pricingNotice;

  const table = document.createElement('table');
  table.className = 'rp-landing-table';
  const tbody = document.createElement('tbody');

  const freeRow = document.createElement('tr');
  const freeTh = document.createElement('th');
  freeTh.scope = 'row';
  freeTh.textContent = copy.pricingFreeTitle;
  const freeTd = document.createElement('td');
  freeTd.textContent = resolvePricingFreeDetail(copy.pricingFreeDetail); // 0180: 베타 중에는 하단 표기가 빠지므로 문구도 함께 바뀐다
  freeRow.append(freeTh, freeTd);

  const proRow = document.createElement('tr');
  const proTh = document.createElement('th');
  proTh.scope = 'row';
  proTh.textContent = copy.pricingProTitle;
  const proTd = document.createElement('td');
  proTd.textContent = copy.pricingProDetail;
  proRow.append(proTh, proTd);

  tbody.append(freeRow, proRow);
  table.appendChild(tbody);
  pricing.append(prH2, prNote, table);

  // v0.2(1/19) ENABLE_PRO_UI = true 전환 시 단일 플래그로 Polar Checkout Link 버튼 자동 활성화
  if (showProCheckoutCta) {
    const proActionWrap = document.createElement('div');
    proActionWrap.className = 'rp-landing-pro-action';
    const proCheckoutLink = document.createElement('a');
    proCheckoutLink.href = POLAR_PRO_CHECKOUT_URL;
    proCheckoutLink.target = '_blank';
    proCheckoutLink.rel = 'noopener noreferrer';
    proCheckoutLink.className = 'rp-landing-cta';
    proCheckoutLink.textContent = copy.pricingProCta;
    proCheckoutLink.addEventListener('click', () => {
      trackEvent('checkout_open', { src: srcParam });
    });
    proActionWrap.appendChild(proCheckoutLink);
    pricing.appendChild(proActionWrap);
  }

  // 6) 정직한 로드맵 (#roadmap — 미탑재 기능은 전부 "출시 예정"으로만 표기, "지원" 표기 0)
  const roadmap = document.createElement('section');
  roadmap.id = 'roadmap';
  roadmap.className = 'rp-landing-section';
  const rmH2 = document.createElement('h2');
  rmH2.textContent = copy.roadmapTitle;
  const rmStatus = document.createElement('p');
  rmStatus.textContent = copy.roadmapStatus;

  const rmList = document.createElement('ul');
  rmList.className = 'rp-landing-roadmap-list';
  for (const upcoming of copy.roadmapUpcoming) {
    const li = document.createElement('li');
    const tag = document.createElement('span');
    tag.className = 'rp-landing-upcoming-tag';
    tag.textContent = copy.roadmapBadge;
    const label = document.createElement('span');
    label.textContent = upcoming;
    li.append(tag, label);
    rmList.appendChild(li);
  }
  roadmap.append(rmH2, rmStatus, rmList);

  main.append(hero, how, examples, pricing, roadmap);

  // 7) 푸터 (#476 필수 4종: 이용약관 · 개인정보처리방침 · 환불 안내 · support@repaginate.app + 라이선스 + 사업자 정보 예약 줄)
  const footer = document.createElement('footer');
  footer.className = 'rp-landing-footer';

  const footerList = document.createElement('ul');
  footerList.className = 'rp-landing-footer-links';
  for (const linkSpec of copy.footerLinks) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = linkSpec.href;
    a.textContent = linkSpec.label;
    li.appendChild(a);
    footerList.appendChild(li);
  }

  // #476 · 235 C-1-4: 통신판매업자 신원정보 표시 예약 슬롯 (JL-2 문안 및 운영자 확정값 전용, 에이전트 임의 기재 금지)
  const bizReservedSlot = document.createElement('p');
  bizReservedSlot.className = 'rp-landing-biz-slot';
  bizReservedSlot.dataset.bizInfo = 'reserved';
  bizReservedSlot.hidden = true;

  footer.append(footerList, bizReservedSlot);

  wrap.append(nav, main, footer);
  root.appendChild(wrap);

  trackEvent('page_view', { src: srcParam });

  theme.set(theme.mode(), false); // 0043: 방금 만든 브랜드 source에 현재 모드 반영

  return () => {
    themeToggle.dispose();
    root.replaceChildren();
  };
}
