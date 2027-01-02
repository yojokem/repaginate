// 0043 (553-클로드 · 554-Muse): 테마 3단(시스템/라이트/다크) 순환 · localStorage 'rp-theme' 1키.
// 저장 모드(ThemeMode)와 실제 적용 테마(ResolvedTheme)를 분리한다. DOM·저장소는 주입받아 node 테스트가 가능하다.
// 첫 페인트 전 적용은 public/theme-init.js(같은 규칙의 무의존 사본)가 맡는다. 두 파일의 키·값은 테스트로 묶는다.

export const THEME_KEY = 'rp-theme';
export const THEME_MODES = ['system', 'light', 'dark'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];
export type ResolvedTheme = 'light' | 'dark';

/** 554 조건 2: 기존 토큰 쌍의 배경값만 쓴다(신규 색상 0). */
export const THEME_COLOR: Record<ResolvedTheme, string> = { light: '#FAFAFA', dark: '#111113' };
export const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** 554 조건 4: 화이트리스트 외 값은 모두 시스템. */
export function parseThemeMode(v: unknown): ThemeMode {
  return typeof v === 'string' && (THEME_MODES as readonly string[]).includes(v) ? (v as ThemeMode) : 'system';
}

/** 저장소 접근 예외(프라이빗 모드·차단)는 삼키고 시스템으로 본다. */
export function readThemeMode(storage: StorageLike | null | undefined): ThemeMode {
  try {
    return parseThemeMode(storage?.getItem(THEME_KEY));
  } catch {
    return 'system';
  }
}

/** 저장 실패는 false. 세션 안의 동작(적용)은 호출 쪽에서 그대로 유지한다. */
export function writeThemeMode(storage: StorageLike | null | undefined, mode: ThemeMode): boolean {
  try {
    if (!storage) return false;
    storage.setItem(THEME_KEY, parseThemeMode(mode));
    return true;
  } catch {
    return false;
  }
}

/** 554 조건 2: 시스템 → 라이트 → 다크 → 시스템. */
export function nextThemeMode(mode: ThemeMode): ThemeMode {
  const i = THEME_MODES.indexOf(parseThemeMode(mode));
  return THEME_MODES[(i + 1) % THEME_MODES.length];
}

export function resolveTheme(mode: ThemeMode, systemDark: boolean): ResolvedTheme {
  if (mode === 'light' || mode === 'dark') return mode;
  return systemDark ? 'dark' : 'light';
}

const MODE_LABEL: Record<ThemeMode, string> = { system: '시스템', light: '라이트', dark: '다크' };

/** 554 조건 2: aria-label·title에 현재 모드와 다음 모드를 함께 적는다. */
export function themeToggleLabel(mode: ThemeMode): string {
  const next = MODE_LABEL[nextThemeMode(mode)];
  // 받침(ㄹ 제외) 있으면 '으로': 시스템으로 · 라이트로 · 다크로
  const code = next.charCodeAt(next.length - 1) - 0xac00;
  const jong = code >= 0 && code < 11172 ? code % 28 : 0;
  return `테마: ${MODE_LABEL[mode]}, 눌러서 ${next}${jong && jong !== 8 ? '으로' : '로'}`;
}

/** 브랜드 <picture>의 다크 <source> 표시용. 이 속성이 붙은 source만 갱신한다. */
export const BRAND_SOURCE_ATTR = 'data-rp-theme-source';

/** 다크 <source>의 media: 수동 다크는 항상, 수동 라이트는 절대 안 함, 시스템은 OS 쿼리. */
export function brandSourceMedia(mode: ThemeMode): string {
  if (mode === 'dark') return 'all';
  if (mode === 'light') return 'not all';
  return SYSTEM_DARK_QUERY;
}

interface ElementLike {
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  getAttribute(name: string): string | null;
}
export interface DocumentLike {
  documentElement: ElementLike;
  querySelectorAll(selector: string): ArrayLike<ElementLike>;
}

/**
 * 554 조건 1·5·6: data-theme(수동만) · 브랜드 source media · meta theme-color를 한 번에 맞춘다.
 * 시스템 모드는 data-theme을 지워 기존 @media (prefers-color-scheme: dark)가 그대로 적용된다.
 */
export function applyTheme(doc: DocumentLike, mode: ThemeMode, systemDark: boolean): ResolvedTheme {
  const m = parseThemeMode(mode);
  const resolved = resolveTheme(m, systemDark);
  const root = doc.documentElement;
  if (m === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', m);

  const sources = doc.querySelectorAll(`source[${BRAND_SOURCE_ATTR}]`);
  for (let i = 0; i < sources.length; i++) sources[i].setAttribute('media', brandSourceMedia(m));

  // index.html의 meta theme-color 2개(라이트/다크 media). 수동이면 둘 다 적용 테마 색, 시스템이면 원래 값.
  const metas = doc.querySelectorAll('meta[name="theme-color"]');
  for (let i = 0; i < metas.length; i++) {
    const own: ResolvedTheme = (metas[i].getAttribute('media') ?? '').includes('dark') ? 'dark' : 'light';
    metas[i].setAttribute('content', THEME_COLOR[m === 'system' ? own : resolved]);
  }
  return resolved;
}

export interface ThemeController {
  mode(): ThemeMode;
  resolved(): ResolvedTheme;
  /** 다음 모드로 넘기고 저장한다. 저장 실패해도 화면은 바뀐다. */
  cycle(): ThemeMode;
  set(mode: ThemeMode, persist?: boolean): void;
  subscribe(fn: (mode: ThemeMode, resolved: ResolvedTheme) => void): () => void;
  dispose(): void;
}

interface MediaQueryLike {
  matches: boolean;
  addEventListener?(type: 'change', fn: () => void): void;
  removeEventListener?(type: 'change', fn: () => void): void;
}

/** 0044 LOW-557-2: 다른 탭의 rp-theme 변경(storage 이벤트). key null = 다른 탭의 clear(). */
export interface StorageEventLike { key: string | null }
interface EventTargetLike {
  addEventListener(type: 'storage', fn: (e: StorageEventLike) => void): void;
  removeEventListener(type: 'storage', fn: (e: StorageEventLike) => void): void;
}

export interface ThemeDeps {
  doc: DocumentLike;
  storage: StorageLike | null;
  media: MediaQueryLike | null;
  events?: EventTargetLike | null;
}

/** 브라우저 기본 의존성. localStorage 접근 자체가 throw하는 환경도 있다. */
export function browserThemeDeps(): ThemeDeps {
  let storage: StorageLike | null = null;
  try { storage = window.localStorage; } catch { storage = null; }
  let media: MediaQueryLike | null = null;
  try { media = window.matchMedia(SYSTEM_DARK_QUERY); } catch { media = null; }
  return { doc: document, storage, media, events: window };
}

/** 554 조건 1: 시스템 모드에서 OS 설정이 바뀌면 matchMedia change로 다시 맞춘다. */
export function createThemeController(deps: ThemeDeps): ThemeController {
  let mode = readThemeMode(deps.storage);
  let resolved: ResolvedTheme = 'light';
  const subs = new Set<(m: ThemeMode, r: ResolvedTheme) => void>();
  const systemDark = () => !!deps.media?.matches;
  const sync = () => {
    resolved = applyTheme(deps.doc, mode, systemDark());
    for (const fn of subs) fn(mode, resolved);
  };
  const onSystem = () => sync();
  deps.media?.addEventListener?.('change', onSystem);
  // 0044 LOW-557-2: 다른 탭이 바꾸면 저장값을 다시 읽어 맞춘다(이 탭은 저장하지 않음 = 핑퐁 0).
  const onStorage = (e: StorageEventLike) => {
    if (e.key !== null && e.key !== THEME_KEY) return;
    const next = readThemeMode(deps.storage);
    // 0057 LOW-560-3: 모드가 같아도 DOM은 다시 맞춘다(다른 스크립트가 data-theme 등을 건드렸어도 자가 복구). 구독 통지는 생략.
    if (next === mode) { resolved = applyTheme(deps.doc, mode, systemDark()); return; }
    mode = next;
    sync();
  };
  deps.events?.addEventListener('storage', onStorage);
  sync();
  return {
    mode: () => mode,
    resolved: () => resolved,
    cycle() {
      mode = nextThemeMode(mode);
      writeThemeMode(deps.storage, mode);
      sync();
      return mode;
    },
    set(next, persist = true) {
      mode = parseThemeMode(next);
      if (persist) writeThemeMode(deps.storage, mode);
      sync();
    },
    subscribe(fn) {
      subs.add(fn);
      fn(mode, resolved);
      return () => subs.delete(fn);
    },
    dispose() {
      deps.media?.removeEventListener?.('change', onSystem);
      deps.events?.removeEventListener('storage', onStorage);
      subs.clear();
    },
  };
}

let shared: ThemeController | null = null;
/** 앱·랜딩이 같은 컨트롤러를 쓴다(라우트 전환 후에도 모드 유지). */
export function getThemeController(): ThemeController {
  if (!shared) shared = createThemeController(browserThemeDeps());
  return shared;
}
