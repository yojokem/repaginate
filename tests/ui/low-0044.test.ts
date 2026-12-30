import { readFileSync, readdirSync, statSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import vm from 'node:vm';
import { describe, it, expect } from 'vitest';
import { THEME_COLOR, THEME_KEY, createThemeController, type DocumentLike, type StorageEventLike } from '../../src/lib/theme';

// 0044: LOW-557-1·557-2·557-3·558-1·558-2 (557-Muse · 558-클로드B)
class El {
  attrs = new Map<string, string>();
  constructor(init: Record<string, string> = {}) { for (const [k, v] of Object.entries(init)) this.attrs.set(k, v); }
  setAttribute(n: string, v: string) { this.attrs.set(n, v); }
  removeAttribute(n: string) { this.attrs.delete(n); }
  getAttribute(n: string) { return this.attrs.get(n) ?? null; }
}
const metas = () => [
  new El({ name: 'theme-color', content: '#FAF8F3', media: '(prefers-color-scheme: light)' }),
  new El({ name: 'theme-color', content: '#141412', media: '(prefers-color-scheme: dark)' }),
];

describe('LOW-557-1 첫 페인트 meta theme-color · 브랜드 초기 media', () => {
  const src = readFileSync('public/theme-init.js', 'utf8');
  const run = (v: string | null) => {
    const root = new El();
    const m = metas();
    const store = { getItem: (k: string) => (k === THEME_KEY ? v : null) };
    runInNewContext(src, { window: { localStorage: store }, document: { documentElement: root, querySelectorAll: () => m } });
    return { theme: root.getAttribute('data-theme'), colors: m.map((x) => x.getAttribute('content')) };
  };
  it('수동 다크·라이트면 meta 2개 모두 적용 테마 색(theme.ts THEME_COLOR와 같은 값)', () => {
    expect(run('dark')).toEqual({ theme: 'dark', colors: [THEME_COLOR.dark, THEME_COLOR.dark] });
    expect(run('light')).toEqual({ theme: 'light', colors: [THEME_COLOR.light, THEME_COLOR.light] });
  });
  it('시스템·이상값은 meta 원값 그대로', () => {
    expect(run(null)).toEqual({ theme: null, colors: ['#FAF8F3', '#141412'] });
    expect(run('evil')).toEqual({ theme: null, colors: ['#FAF8F3', '#141412'] });
  });
  it('앱·랜딩 브랜드 source는 생성 시점에 brandSourceMedia(저장 모드)', () => {
    for (const f of ['src/ui/app.ts', 'src/ui/landing.ts']) {
      const s = readFileSync(f, 'utf8');
      expect(s).toMatch(/\.media = brandSourceMedia\(getThemeController\(\)\.mode\(\)\)/);
      expect(s).not.toMatch(/\.media = '\(prefers-color-scheme: dark\)'/);
    }
  });
});

describe('LOW-557-2 탭 간 동기화(storage 이벤트)', () => {
  const setup = () => {
    const data = new Map<string, string>();
    const root = new El();
    const doc: DocumentLike = { documentElement: root, querySelectorAll: () => [] };
    let fn: ((e: StorageEventLike) => void) | null = null;
    const events = { addEventListener: (_t: 'storage', f: (e: StorageEventLike) => void) => { fn = f; }, removeEventListener: () => { fn = null; } };
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
    const writes: string[] = [];
    const spyStorage = { ...storage, setItem: (k: string, v: string) => { writes.push(v); storage.setItem(k, v); } };
    const t = createThemeController({ doc, storage: spyStorage, media: { matches: false }, events });
    return { t, data, root, fire: (key: string | null) => fn?.({ key }), writes, listening: () => fn !== null };
  };
  it('다른 탭이 rp-theme를 바꾸면 이 탭도 따라가고, 이 탭은 다시 저장하지 않는다', () => {
    const e = setup();
    e.data.set(THEME_KEY, 'dark');
    e.fire(THEME_KEY);
    expect(e.t.mode()).toBe('dark');
    expect(e.root.getAttribute('data-theme')).toBe('dark');
    expect(e.writes).toHaveLength(0);
  });
  it('다른 키는 무시, clear()(key null)는 시스템으로', () => {
    const e = setup();
    e.t.set('light');
    e.data.set(THEME_KEY, 'dark');
    e.fire('other-key');
    expect(e.t.mode()).toBe('light');
    e.data.clear();
    e.fire(null);
    expect(e.t.mode()).toBe('system');
    expect(e.root.getAttribute('data-theme')).toBeNull();
  });
  it('dispose는 storage 구독도 해제', () => {
    const e = setup();
    e.t.dispose();
    expect(e.listening()).toBe(false);
  });
});

// 0046 LOW-563-1: 가드와 자기 테스트가 같은 검출기를 공유 / LOW-563-2: 대소문자 무관
// 0047 LOW-565-1: `not`은 각 쿼리 맨 앞에서만 본다(룩어헤드가 프리루드 전체를 훑어 다크 쿼리까지 빼던 문제), 콤마 목록은 쿼리별 판정
const MEDIA_PRELUDE_SRC = String.raw`@media\b([^{;]*)\{`;
const DARK_FEATURE = /\(\s*prefers-color-scheme\s*:\s*dark\s*\)/i;
function darkMediaStarts(css: string): { index: number; length: number }[] {
  const out: { index: number; length: number }[] = [];
  for (const m of css.matchAll(new RegExp(MEDIA_PRELUDE_SRC, 'gi'))) {
    const queries = m[1].split(',').map((q) => q.trim());
    if (queries.some((q) => !/^not\b/i.test(q) && DARK_FEATURE.test(q))) out.push({ index: m.index!, length: m[0].length });
  }
  return out;
}

describe('LOW-557-3 다크 미디어 블록은 :root 토큰 전용', () => {
  it('styles.css의 @media (prefers-color-scheme: dark) 안에는 :root 하나, --토큰 정의만', () => {
    const css = readFileSync('src/ui/styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    // 0045 LOW-560-2: `@media screen and (prefers-color-scheme: dark)` 같은 변형도 잡는다
    const starts = darkMediaStarts(css);
    expect(starts.length).toBeGreaterThan(0);
    for (const m of starts) {
      let i = m.index + m.length, depth = 1;
      const from = i;
      while (depth > 0 && i < css.length) { if (css[i] === '{') depth++; else if (css[i] === '}') depth--; i++; }
      const body = css.slice(from, i - 1).trim();
      const rule = body.match(/^:root\s*\{([^{}]*)\}$/);
      expect(rule, body.slice(0, 80)).not.toBeNull();
      for (const decl of rule![1].split(';').map((d) => d.trim()).filter(Boolean)) expect(decl).toMatch(/^--[a-z0-9-]+\s*:/);
    }
  });
});

describe('LOW-558-1 정적 페이지(privacy · terms · licenses)도 저장 테마', () => {
  for (const f of ['privacy', 'terms', 'licenses']) {
    it(`${f}.html: head에 theme-init.js, 수동 블록 값 = 기존 라이트/다크 값`, () => {
      const html = readFileSync(`public/${f}.html`, 'utf8');
      const i = html.indexOf('<script src="/theme-init.js"></script>');
      expect(i).toBeGreaterThan(0);
      expect(i).toBeLessThan(html.indexOf('</head>'));
      const pick = (re: RegExp) => html.match(re)?.[1] ?? '';
      const light = pick(/:root\{color-scheme:light dark;([^}]*)\}/);
      const dark = pick(/@media\(prefers-color-scheme:dark\)\{:root\{([^}]*)\}\}/);
      expect(light).not.toBe('');
      expect(dark).not.toBe('');
      expect(pick(/:root\[data-theme=light\]\{color-scheme:light;([^}]*)\}/)).toBe(light);
      expect(pick(/:root\[data-theme=dark\]\{color-scheme:dark;([^}]*)\}/)).toBe(dark);
    });
  }
});

describe('LOW-558-2 /theme-init.js 선캐시 + 오프라인 응답', () => {
  it('install이 /theme-init.js를 캐시하고, 오프라인에서 캐시로 응답', async () => {
    const ORIGIN = 'https://repaginate.app';
    const site: Record<string, string> = { '/': '<!doctype html>', '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p', '/theme-init.js': 'init' };
    const m = new Map<string, any>();
    let online = true;
    const key = (r: any) => new URL(typeof r === 'string' ? r : r.url, ORIGIN).pathname;
    const res = (b: string, ok = true): any => ({ ok, type: 'basic', _b: b, clone() { return res(b, ok); }, text: async () => b });
    const fetch = async (r: any) => { if (!online) throw new TypeError('offline'); const p = key(r); return p in site ? res(site[p]) : res('', false); };
    const cache = { put: async (r: any, v: any) => { m.set(key(r), v); }, match: async (r: any) => m.get(key(r)), addAll: async (u: string[]) => { for (const x of u) m.set(x, await fetch(x)); } };
    const h: Record<string, (e: any) => void> = {};
    const self: any = { location: { origin: ORIGIN }, addEventListener: (t: string, f: any) => { h[t] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} } };
    const caches = { open: async () => cache, keys: async () => ['rp'], delete: async () => true, match: async (r: any) => m.get(key(r)) };
    vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, caches, fetch, URL, Response: { error: () => ({ type: 'error' }) }, Promise, Set });
    const run = async (type: string, extra: any = {}) => {
      const waits: Promise<unknown>[] = [];
      let responded: Promise<any> | undefined;
      h[type]({ ...extra, waitUntil: (p: Promise<unknown>) => waits.push(p), respondWith: (p: Promise<any>) => { responded = p; } });
      const r = responded ? await responded : undefined;
      for (const w of waits) await w.catch(() => undefined);
      return r;
    };
    await run('install');
    expect(m.get('/theme-init.js')?._b).toBe('init');
    online = false;
    const r = await run('fetch', { request: { method: 'GET', url: ORIGIN + '/theme-init.js', mode: 'no-cors' } });
    expect(r?._b).toBe('init');
  });
});

// 0045: LOW-560-1 (560-Muse)
describe('LOW-560-1 정적 페이지에도 meta theme-color 2개(theme-init.js보다 앞)', () => {
  for (const f of ['privacy', 'terms', 'licenses']) {
    it(`${f}.html: 라이트/다크 meta = index.html 값, 스크립트보다 앞`, () => {
      const html = readFileSync(`public/${f}.html`, 'utf8');
      const index = readFileSync('index.html', 'utf8');
      const tags = (h: string) => [...h.matchAll(/<meta name="theme-color" content="(#[0-9A-Fa-f]{6})" media="\(prefers-color-scheme: (light|dark)\)" \/>/g)].map((m) => [m[2], m[1]]);
      expect(tags(html)).toEqual([['light', THEME_COLOR.light], ['dark', THEME_COLOR.dark]]);
      expect(tags(html)).toEqual(tags(index));
      const last = html.lastIndexOf('name="theme-color"');
      expect(last).toBeLessThan(html.indexOf('<script src="/theme-init.js"></script>'));
    });
  }
});

describe('LOW-560-2 다크 미디어 검출 정규식이 변형도 잡는다', () => {
  it('정확형 · screen and · 공백 변형 모두 1건씩', () => {
    for (const s of ['@media (prefers-color-scheme: dark) {', '@media screen and (prefers-color-scheme: dark) {', '@media(prefers-color-scheme:dark){', '@media ( prefers-color-scheme : dark ) and (min-width: 1px) {'])
      expect(darkMediaStarts(s), s).toHaveLength(1);
    expect(darkMediaStarts('@media (prefers-color-scheme: light) {')).toHaveLength(0);
  });
});

// 0046: LOW-563-1·563-2 (563-Muse)
describe('LOW-563 다크 미디어 정규식 공유 상수 · 대소문자 · not 제외', () => {
  it('대문자 변형도 1건, not 쿼리는 0건', () => {
    expect(darkMediaStarts('@MEDIA (PREFERS-COLOR-SCHEME: DARK) {')).toHaveLength(1);
    expect(darkMediaStarts('@media not (prefers-color-scheme: dark) {')).toHaveLength(0);
    expect(darkMediaStarts('@media not screen and (prefers-color-scheme: dark) {')).toHaveLength(0);
  });
  it('가드 블록이 공유 검출기만 쓴다(리터럴 복제 없음)', () => {
    const src = readFileSync('tests/ui/low-0044.test.ts', 'utf8');
    // 0047 LOW-565-2: 정규식 리터럴뿐 아니라 new RegExp('…') 문자열 형태도 센다. 정의 1곳만 허용.
    const at = '@' + 'media';
    const forms = [at + '[^{;]', at + '(?!', at + '\\b'];
    const hits = forms.reduce((n, f) => n + (src.split(f).length - 1), 0);
    expect(hits).toBe(1);
    expect(src.split('darkMediaStarts(css)').length - 1).toBeGreaterThanOrEqual(1);
  });
});

// 0047: LOW-565-1·565-2 (565-Muse)
describe('LOW-565 not은 쿼리 앞에서만 · 콤마 목록 쿼리별', () => {
  it('뒤쪽 not·콤마 2번째 다크 쿼리는 다크로 잡고, 앞 not만 제외', () => {
    expect(darkMediaStarts('@media (prefers-color-scheme: dark) and (not (min-width: 1px)) {')).toHaveLength(1);
    expect(darkMediaStarts('@media not screen, (prefers-color-scheme: dark) {')).toHaveLength(1);
    expect(darkMediaStarts('@media print, not (prefers-color-scheme: dark) {')).toHaveLength(0);
    expect(darkMediaStarts('@media NOT all and (prefers-color-scheme: dark) {')).toHaveLength(0);
  });
  it('new RegExp 문자열 형태 복제도 검출된다(검사 자체 확인)', () => {
    const at = '@' + 'media';
    const fake = "new RegExp('" + at + "[^{;]*dark')";
    expect(fake.split(at + '[^{;]').length - 1).toBe(1);
  });
});

// 0048: LOW-568-1 (568-Muse) 복제 검사를 tests/ 전체로, 공백 뒤 형태 정규식도 센다
function testFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = dir + '/' + n;
    // 0056 LOW-571-1: .tsx·.js·.mjs 테스트도 범위에 넣는다
    return statSync(p).isDirectory() ? testFiles(p) : /\.(?:test|spec)\.(?:ts|tsx|js|mjs)$/.test(n) ? [p] : [];
  });
}
describe('LOW-568-1 다크 미디어 검출기 정의는 tests/ 전체에서 1곳', () => {
  const at = '@' + 'media';
  const forms = [at + '[^{;]', at + '(?!', at + '\\b', at + '\\s'];
  // 정규식 안의 공백 뒤 형태(이스케이프된 괄호) + 다크 특성이 한 줄에 같이 있으면 검출기 복제로 본다. indexOf용 평문 리터럴은 제외.
  // 0056 LOW-571-1 (571-Muse): 공백 0칸·2칸 이상·탭, new RegExp 문자열의 이중 이스케이프(\\\\s·\\\\()까지. 백슬래시가 1개 이상 있어야 하므로 평문 리터럴은 여전히 제외.
  const escapedAfter = new RegExp(at + '[ \\t]*\\\\+(?:\\(|s)');
  const escapedDark = (line: string) => escapedAfter.test(line) && /prefers-color-scheme/i.test(line);
  it('정의는 low-0044 한 곳, 다른 테스트 파일엔 0', () => {
    const files = testFiles('tests');
    expect(files).toContain('tests/ui/low-0044.test.ts');
    const per = files.map((f) => {
      const src = readFileSync(f, 'utf8');
      const n = forms.reduce((k, x) => k + (src.split(x).length - 1), 0) + src.split('\n').filter(escapedDark).length;
      return [f, n] as const;
    }).filter(([, n]) => n > 0);
    // low-0044 = 검출기 정의 1 + 정적 HTML 최소화 블록 값 추출(LOW-558-1 테스트의 dark pick) 1
    expect(per).toEqual([['tests/ui/low-0044.test.ts', 2]]);
  });
  it('공백 뒤 형태 복제도 검출된다(검사 자체 확인) · 평문 indexOf 리터럴은 제외', () => {
    expect(escapedDark('const r = /' + at + ' \\(prefers-color-scheme: dark\\)/;')).toBe(true);
    expect(escapedDark("css.indexOf('" + at + " (prefers-color-scheme: dark)')")).toBe(false);
    expect(escapedDark('/' + at + ' \\(max-width: 640px\\)/')).toBe(false);
    expect(("new RegExp('" + at + "\\s*dark')").split(forms[3]).length - 1).toBe(1);
  });
  it('0056 LOW-571-1 우회 3형(이중 이스케이프·공백 0칸·공백 2칸)도 검출', () => {
    expect(escapedDark('new RegExp("' + at + '\\\\s*\\\\(prefers-color-scheme:\\\\s*dark")')).toBe(true);
    expect(escapedDark('/' + at + '\\(prefers-color-scheme: dark\\)/')).toBe(true);
    expect(escapedDark('/' + at + '  \\(prefers-color-scheme: dark\\)/')).toBe(true);
    expect(escapedDark('/' + at + '\t\\(prefers-color-scheme: dark\\)/')).toBe(true);
    expect(escapedDark("css.indexOf('" + at + "  (prefers-color-scheme: dark)')")).toBe(false);
  });
});

// 0053: LOW-613-1 (613-안티 실측, 614-Muse 권고)
describe('LOW-613-1 /licenses.html 표 셀 긴 토큰 줄바꿈 (360px 가로 넘침 방지)', () => {
  it('th,td 규칙에 overflow-wrap:anywhere, table display는 그대로', () => {
    const html = readFileSync('public/licenses.html', 'utf8');
    const cell = html.match(/th,td\{([^}]*)\}/)?.[1] ?? '';
    expect(cell).toMatch(/(^|;)overflow-wrap:anywhere(;|$)/);
    const table = html.match(/(?:^|[}>])table\{([^}]*)\}/)?.[1] ?? '';
    expect(table).not.toBe('');
    expect(table).not.toMatch(/display:/);
  });
});
