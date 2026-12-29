import { normalizeSourceChannel, trackEvent, type SourceChannel } from '../lib/analytics';
import { resolvePrefillTarget } from '../lib/prefill';
import { ENABLE_PRO_UI, POLAR_PRO_CHECKOUT_URL } from './pro-modal';
import { BRAND_SOURCE_ATTR, brandSourceMedia, getThemeController } from '../lib/theme';
import { createThemeToggle } from './theme-toggle';

/** 235-클로드 C-1-1 · 237-피클 확정 에디토리얼 컬러 토큰 정본 */
export const EDITORIAL_TOKENS = Object.freeze({
  light: Object.freeze({
    paper: '#FAF8F3',
    ink: '#1A1916',
    muted: '#5C574F',
    accent: '#7A2E2E',
    onAccent: '#FAF8F3',
    rule: '#E4DFD4',
  }),
  dark: Object.freeze({
    paper: '#141412',
    ink: '#FAF8F3',
    muted: '#A8A196',
    accent: '#C46A5A',
    onAccent: '#141412',
    rule: '#34322D',
  }),
});

/** 235-클로드 C-1-4 · 237-피클 확정 랜딩 카피 정본 v1.1 (과장 0 · 미탑재 포맷 "출시 예정"만 · 푸터 필수 4종+1) */
export const LANDING_COPY_V1_1 = Object.freeze({
  ko: Object.freeze({
    pageTitle: 'Repaginate · 붙여 넣은 글을 A4 2단 PDF로',
    heroTitle: '붙여 넣은 글이 인쇄할 수 있는 A4 문서가 됩니다',
    heroBody:
      '붙여 넣은 원고를 인쇄할 수 있는 문서로 다시 짜는 편집기입니다. 노션이나 메모 앱에서 복사한 내용을 붙여 넣으면 2단 요약, 개조식, 보고서 형식의 PDF로 다시 짜 줍니다. 설치도 로그인도 없고, 원문은 브라우저 안에서 처리합니다.',
    cta: '무료로 바로 조판하기',
    trustLine: '로그인 없이 씁니다. 원문은 서버로 보내지 않습니다.',
    howTitle: '작동 방식',
    howBody:
      '글을 붙여 넣으면 제목과 목록 구조를 읽어 형식에 맞게 나누고, 미리보기에서 확인한 뒤 PDF로 저장합니다.',
    examplesTitle: '샘플로 바로 보기',
    examples: Object.freeze([
      Object.freeze({
        label: '치트시트 샘플 열기',
        desc: '2단 요약 형식',
        preset: '2col',
        sample: 'cheatsheet',
      }),
      Object.freeze({
        label: '회의록 샘플 열기',
        desc: '2단 요약 형식',
        preset: '2col',
        sample: 'minutes',
      }),
      Object.freeze({
        label: '리포트 샘플 열기',
        desc: 'A4 보고서 형식',
        preset: 'report',
        sample: 'report',
      }),
    ]),
    pricingTitle: '요금제',
    pricingNotice:
      '1월 5일 v0.1까지는 모든 기본 형식을 무료로 씁니다. Pro는 1월 19일 v0.2부터 구매할 수 있습니다.',
    pricingFreeTitle: 'Free $0',
    pricingFreeDetail: '모든 기본 형식 · 개인·상업 이용 가능 · PDF 하단에 작은 Repaginate 표기',
    pricingProTitle: 'Pro $29 한 번 결제',
    pricingProDetail:
      '하단 표기 제거 · v0.x 기간에 나오는 추가 템플릿 팩 포함(1월 19일부터) · 구매 후 14일 안에는 이유 없이 전액 환불 · 환불 시 라이선스 키는 즉시 비활성화',
    pricingProCta: 'Repaginate Pro 구매 ($29)',
    roadmapTitle: '로드맵',
    roadmapStatus:
      '12월 24일 첫 공개 빌드, 12월 26일부터 repaginate.app에서 운영 중. 1월 5일 v0.1, 1월 19일 v0.2 예정.',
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
    pricingNotice:
      'Every basic layout is free through v0.1 (Jan 5). Pro becomes available with v0.2 (Jan 19).',
    pricingFree: 'Free $0 · All basic layouts · Personal and commercial use · Small Repaginate mark in the PDF footer',
    pricingPro:
      'Pro $29 one-time · Removes the footer mark · Includes template packs released during v0.x (from Jan 19) · Full refund within 14 days, no questions asked · Refunded license keys are deactivated immediately',
    roadmapStatus:
      'First public build on Dec 24, live at repaginate.app since Dec 26. v0.1 planned Jan 5, v0.2 planned Jan 19.',
    roadmapUpcoming: Object.freeze([
      'Bring in Hangul and PowerPoint drafts and re-lay them out',
      'Mind map export',
      'Cloud sync',
    ]),
  }),
});

export interface RouteDecision {
  view: 'landing' | 'app';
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
  // 182 §5 준수: 가짜 HTML UI 목업 금지(실물 전/후 캡처 확정 전에는 그리지 않고 실제 샘플 프리필로 직결)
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

  const trust = document.createElement('p');
  trust.className = 'rp-landing-trust';
  trust.textContent = copy.trustLine;

  hero.append(h1, lead, ctaRow, trust);

  // 3) 작동 방식 (#how — 3열 기능 카드 대신 한 문단 문장 · 182 §4 · 235 C-1-4)
  const how = document.createElement('section');
  how.id = 'how';
  how.className = 'rp-landing-section';
  const howH2 = document.createElement('h2');
  howH2.textContent = copy.howTitle;
  const howP = document.createElement('p');
  howP.textContent = copy.howBody;
  how.append(howH2, howP);

  // 4) 실제 사용 사례 3종 샘플 프리필 (#examples — 치트시트 · 회의록 · 리포트)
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
  freeTd.textContent = copy.pricingFreeDetail;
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
