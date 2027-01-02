import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, it, expect } from 'vitest';
import {
  THEME_KEY,
  THEME_MODES,
  applyTheme,
  brandSourceMedia,
  createThemeController,
  nextThemeMode,
  parseThemeMode,
  readThemeMode,
  themeToggleLabel,
  writeThemeMode,
  type DocumentLike,
  type StorageLike,
} from '../../src/lib/theme';

// ---- 가짜 DOM·저장소·matchMedia (LOW-549-2: 문자열 대신 동작 테스트) ----
class FakeEl {
  attrs = new Map<string, string>();
  constructor(init: Record<string, string> = {}) { for (const [k, v] of Object.entries(init)) this.attrs.set(k, v); }
  setAttribute(n: string, v: string) { this.attrs.set(n, v); }
  removeAttribute(n: string) { this.attrs.delete(n); }
  getAttribute(n: string) { return this.attrs.get(n) ?? null; }
}
function fakeDoc() {
  const root = new FakeEl();
  const source = new FakeEl({ 'data-rp-theme-source': '', media: '(prefers-color-scheme: dark)' });
  const metaLight = new FakeEl({ name: 'theme-color', content: '#FAFAFA', media: '(prefers-color-scheme: light)' });
  const metaDark = new FakeEl({ name: 'theme-color', content: '#111113', media: '(prefers-color-scheme: dark)' });
  const doc: DocumentLike = {
    documentElement: root,
    querySelectorAll: (sel: string) => (sel.startsWith('source') ? [source] : sel.startsWith('meta') ? [metaLight, metaDark] : []),
  };
  return { doc, root, source, metaLight, metaDark };
}
function memStorage(init: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(init));
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); } };
}
const throwingStorage: StorageLike = {
  getItem() { throw new Error('SecurityError'); },
  setItem() { throw new Error('QuotaExceededError'); },
};
function fakeMedia(matches: boolean) {
  let fn: (() => void) | null = null;
  return {
    matches,
    addEventListener: (_t: 'change', f: () => void) => { fn = f; },
    removeEventListener: () => { fn = null; },
    flip(v: boolean) { this.matches = v; fn?.(); },
    get listening() { return fn !== null; },
  };
}

describe('0043 저장 방어 (554 조건 4)', () => {
  it('저장값 없음 = 시스템', () => {
    expect(readThemeMode(memStorage())).toBe('system');
    expect(readThemeMode(null)).toBe('system');
  });
  it('화이트리스트 외 값은 시스템으로 폴백', () => {
    for (const bad of ['', 'Dark', 'auto', '"dark"', 'dark ', 'null', '<script>']) {
      expect(readThemeMode(memStorage({ [THEME_KEY]: bad })), bad).toBe('system');
    }
    expect(parseThemeMode(42)).toBe('system');
    expect(readThemeMode(memStorage({ [THEME_KEY]: 'dark' }))).toBe('dark');
  });
  it('저장소 예외는 크래시 0 · 세션 안 동작은 유지', () => {
    expect(readThemeMode(throwingStorage)).toBe('system');
    expect(writeThemeMode(throwingStorage, 'dark')).toBe(false);
    const { doc, root } = fakeDoc();
    const c = createThemeController({ doc, storage: throwingStorage, media: fakeMedia(false) });
    expect(() => c.cycle()).not.toThrow();
    expect(c.mode()).toBe('light');
    expect(root.getAttribute('data-theme')).toBe('light');
  });
  it('저장 키는 rp-theme 1개, 값은 3종만', () => {
    const s = memStorage();
    const c = createThemeController({ doc: fakeDoc().doc, storage: s, media: fakeMedia(false) });
    c.cycle(); c.cycle(); c.cycle();
    expect([...s.data.keys()]).toEqual([THEME_KEY]);
    expect(THEME_MODES).toContain(s.data.get(THEME_KEY));
  });
});

describe('0043 순환·라벨 (554 조건 2)', () => {
  it('시스템 → 라이트 → 다크 → 시스템', () => {
    expect(nextThemeMode('system')).toBe('light');
    expect(nextThemeMode('light')).toBe('dark');
    expect(nextThemeMode('dark')).toBe('system');
  });
  it('라벨에 현재·다음 모드', () => {
    expect(themeToggleLabel('system')).toBe('테마: 시스템, 눌러서 라이트로');
    expect(themeToggleLabel('dark')).toBe('테마: 다크, 눌러서 시스템으로');
  });
});

describe('0043 적용 (554 조건 1·6)', () => {
  it('시스템은 data-theme 제거, 수동은 설정', () => {
    const { doc, root } = fakeDoc();
    applyTheme(doc, 'dark', false);
    expect(root.getAttribute('data-theme')).toBe('dark');
    applyTheme(doc, 'system', true);
    expect(root.getAttribute('data-theme')).toBeNull();
  });
  it('브랜드 다크 source media: 수동 다크 all · 수동 라이트 not all · 시스템 OS 쿼리', () => {
    const { doc, source } = fakeDoc();
    applyTheme(doc, 'dark', false);
    expect(source.getAttribute('media')).toBe('all');
    applyTheme(doc, 'light', true);
    expect(source.getAttribute('media')).toBe('not all');
    applyTheme(doc, 'system', true);
    expect(source.getAttribute('media')).toBe(brandSourceMedia('system'));
  });
  it('meta theme-color는 실제 적용 테마를 따른다', () => {
    const { doc, metaLight, metaDark } = fakeDoc();
    applyTheme(doc, 'dark', false);
    expect([metaLight.getAttribute('content'), metaDark.getAttribute('content')]).toEqual(['#111113', '#111113']);
    applyTheme(doc, 'system', false);
    expect([metaLight.getAttribute('content'), metaDark.getAttribute('content')]).toEqual(['#FAFAFA', '#111113']);
  });
  it('시스템 모드에서 OS 변경 시 다시 맞춘다(마크 포함), 수동 모드는 그대로', () => {
    const { doc, source } = fakeDoc();
    const media = fakeMedia(false);
    const seen: string[] = [];
    const c = createThemeController({ doc, storage: memStorage(), media });
    c.subscribe((_m, r) => seen.push(r));
    expect(c.resolved()).toBe('light');
    media.flip(true);
    expect(c.resolved()).toBe('dark');
    expect(seen.at(-1)).toBe('dark');
    expect(source.getAttribute('media')).toBe('(prefers-color-scheme: dark)');
    c.set('light');
    media.flip(true);
    expect(c.resolved()).toBe('light');
    expect(source.getAttribute('media')).toBe('not all');
    c.dispose();
    expect(media.listening).toBe(false);
  });
  it('기기 기록 지우기 후 set(system, false)는 저장하지 않는다', () => {
    const s = memStorage({ [THEME_KEY]: 'dark' });
    const c = createThemeController({ doc: fakeDoc().doc, storage: s, media: fakeMedia(false) });
    s.data.clear(); // localStorage.clear()
    c.set('system', false);
    expect(s.data.size).toBe(0);
    expect(c.mode()).toBe('system');
  });
});

describe('0043 첫 페인트 (554 조건 3) · public/theme-init.js', () => {
  const src = readFileSync('public/theme-init.js', 'utf8');
  const run = (store: StorageLike | 'throw') => {
    const root = new FakeEl();
    const window = store === 'throw' ? { get localStorage(): StorageLike { throw new Error('SecurityError'); } } : { localStorage: store };
    runInNewContext(src, { window, document: { documentElement: root } });
    return root.getAttribute('data-theme');
  };
  it('저장값 light/dark만 적용, 나머지·예외는 속성 없음', () => {
    expect(run(memStorage({ [THEME_KEY]: 'dark' }))).toBe('dark');
    expect(run(memStorage({ [THEME_KEY]: 'light' }))).toBe('light');
    expect(run(memStorage({ [THEME_KEY]: 'system' }))).toBeNull();
    expect(run(memStorage({ [THEME_KEY]: 'evil' }))).toBeNull();
    expect(run('throw')).toBeNull();
  });
  it('index.html: 모듈 앞 <head>에서 동기 로드(인라인 아님, CSP self)', () => {
    const html = readFileSync('index.html', 'utf8');
    const i = html.indexOf('<script src="/theme-init.js"></script>');
    expect(i).toBeGreaterThan(0);
    expect(i).toBeLessThan(html.indexOf('</head>'));
    expect(i).toBeLessThan(html.indexOf('type="module"'));
    expect(src).toContain(`'${THEME_KEY}'`);
  });
});

// ---- CSS: 수동 블록 = 기존 토큰 쌍(신규 색상 0) · color-scheme · 대비 ----
const css = readFileSync('src/ui/styles.css', 'utf8');
const defsOf = (block: string) => new Map([...block.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const blockOf = (sel: string) => { const i = css.indexOf(sel); return css.slice(css.indexOf('{', i) + 1, css.indexOf('}', i)); };
const lightRoot = defsOf(css.slice(0, css.indexOf('@media (prefers-color-scheme: dark)')));
const darkRoot = defsOf(css.slice(css.indexOf('@media (prefers-color-scheme: dark)'), css.indexOf('* { box-sizing')));
const isColor = (v: string) => /^#|^rgb/i.test(v);

function lum(hex: string) {
  const n = hex.replace('#', '');
  const c = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe('0043 CSS (554 조건 6·7)', () => {
  const manualLight = defsOf(blockOf(':root[data-theme="light"]'));
  const manualDark = defsOf(blockOf(':root[data-theme="dark"]'));
  it('수동 라이트/다크 = 기존 라이트/다크 색값 토큰과 같다', () => {
    for (const [k, v] of lightRoot) if (isColor(v)) expect(manualLight.get(k), k).toBe(v);
    for (const [k, v] of darkRoot) if (isColor(v)) expect(manualDark.get(k), k).toBe(v);
    for (const [k] of manualDark) expect(darkRoot.has(k), k).toBe(true);
  });
  it('테마별 color-scheme 선언', () => {
    expect(blockOf(':root[data-theme="light"]')).toContain('color-scheme: light;');
    expect(blockOf(':root[data-theme="dark"]')).toContain('color-scheme: dark;');
  });
  it('토글 40×40 이상', () => {
    const b = blockOf('.rp-theme-toggle {');
    expect(b).toContain('width: 40px;');
    expect(b).toContain('height: 40px;');
  });
  it('531 T-2: 아이콘(--ink)·경계(--muted) 대비 3:1 이상, 양 테마 수치', () => {
    const rows = [
      ['light', 'icon', lightRoot.get('--ink')!, lightRoot.get('--paper')!],
      ['light', 'border', lightRoot.get('--muted')!, lightRoot.get('--paper')!],
      ['dark', 'icon', manualDark.get('--ink')!, manualDark.get('--paper')!],
      ['dark', 'border', manualDark.get('--muted')!, manualDark.get('--paper')!],
    ] as const;
    for (const [t, part, fg, bg] of rows) {
      const r = ratio(fg, bg);
      console.log(`[0043 contrast] ${t} ${part} ${fg}/${bg} = ${r.toFixed(2)}:1`);
      expect(r, `${t} ${part}`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('0043 배치 (554 Q1·조건 5)', () => {
  const app = readFileSync('src/ui/app.ts', 'utf8');
  const landing = readFileSync('src/ui/landing.ts', 'utf8');
  it('앱 헤더 맨 오른쪽에 토글', () => {
    expect(app).toMatch(/header\.append\([^)]*inAppExternalBtn, themeToggle\.el\)/);
  });
  it('앱·랜딩 브랜드 source에 표시 속성, 랜딩 nav에도 토글', () => {
    expect(app).toContain('brandDarkSrc.setAttribute(BRAND_SOURCE_ATTR');
    expect(landing).toContain('darkSource.setAttribute(BRAND_SOURCE_ATTR');
    expect(landing).toContain('navLinks.append(themeToggle.el)');
  });
  it('기기 기록 지우기 성공 시 시스템으로 되돌림', () => {
    const wipe = app.slice(app.indexOf("wipeBtn.addEventListener('click'"), app.indexOf('// 단축키'));
    expect(wipe).toMatch(/await wipeAllLocalData\(\);\s*theme\.set\('system', false\)/);
  });
});
