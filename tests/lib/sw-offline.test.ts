import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

/** 0032 MED-511-1: sw.js를 가짜 SW 전역에서 실행해 첫 방문 자산 선캐시·셸 갱신·오프라인 재방문을 확인한다. */
const SRC = readFileSync('public/sw.js', 'utf8');
const ORIGIN = 'https://repaginate.app';

function mkRes(body: string, ok = true) {
  const make = (): any => ({ ok, type: 'basic', status: ok ? 200 : 500, _b: body, clone: () => make(), text: async () => body });
  return make();
}

function setup(site: Record<string, string>, ctx: Record<string, unknown> = {}) {
  const store = new Map<string, Map<string, any>>();
  let online = true;
  const key = (r: any) => new URL(typeof r === 'string' ? r : r.url, ORIGIN).pathname;
  const cacheOf = (n: string) => {
    if (!store.has(n)) store.set(n, new Map());
    const m = store.get(n)!;
    return {
      put: async (r: any, res: any) => { m.set(key(r), res); },
      match: async (r: any) => m.get(key(r)),
      addAll: async (urls: string[]) => { for (const u of urls) m.set(u, await fakeFetch(u)); },
    };
  };
  const fetchedPaths: string[] = [];
  const failing = new Set<string>();
  const fakeFetch = async (r: any) => {
    if (!online) throw new TypeError('offline');
    const p = key(r);
    fetchedPaths.push(p);
    if (failing.has(p)) throw new TypeError('network');
    return p in site ? mkRes(site[p]) : mkRes('', false);
  };
  const handlers: Record<string, (e: any) => void> = {};
  const self: any = {
    location: { origin: ORIGIN },
    addEventListener: (t: string, h: any) => { handlers[t] = h; },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  const caches = {
    open: async (n: string) => cacheOf(n),
    keys: async () => [...store.keys()],
    delete: async (n: string) => store.delete(n),
    match: async (r: any, o?: { cacheName?: string }) => {
      if (o?.cacheName) return store.get(o.cacheName)?.get(key(r));
      for (const m of store.values()) { const hit = m.get(key(r)); if (hit) return hit; }
      return undefined;
    },
  };
  vm.runInNewContext(SRC, { self, caches, fetch: fakeFetch, URL, Response: { error: () => ({ type: 'error' }) }, Promise, Set, ...ctx });
  const run = async (type: string, extra: any = {}) => {
    const waits: Promise<unknown>[] = [];
    let responded: Promise<any> | undefined;
    handlers[type]({ ...extra, waitUntil: (p: Promise<unknown>) => waits.push(p), respondWith: (p: Promise<any>) => { responded = p; } });
    const res = responded ? await responded : undefined;
    for (let i = 0; i < waits.length; i++) await waits[i];
    return res;
  };
  const nav = (path: string) => run('fetch', { request: { method: 'GET', url: ORIGIN + path, mode: 'navigate' } });
  const get = (path: string) => run('fetch', { request: { method: 'GET', url: ORIGIN + path, mode: 'cors' } });
  return { store, caches, run, nav, get, setOnline: (v: boolean) => { online = v; }, fetched: () => fetchedPaths, fetchCount: () => fetchedPaths.length, failOn: (p: string) => { failing.add(p); } };
}

const html = (h: string) => `<!doctype html><link rel="stylesheet" href="/assets/index-${h}.css"><script type="module" src="/assets/index-${h}.js"></script>`;

describe('0032 SW 오프라인 재방문 (MED-511-1)', () => {
  it('install이 셸 HTML·CSS가 가리키는 /assets·/fonts를 선캐시 → 오프라인 재방문에 셸·자산 모두 응답', async () => {
    const env = setup({
      '/': html('a1'), '/assets/index-a1.js': 'js', '/assets/index-a1.css': '@font-face{src:url(/fonts/Pretendard.woff2)}',
      '/fonts/Pretendard.woff2': 'font', '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p',
    });
    await env.run('install');
    await env.run('activate');
    const c = [...env.store.values()][0];
    expect([...c.keys()].sort()).toEqual(['/', '/assets/index-a1.css', '/assets/index-a1.js', '/fonts/Pretendard.woff2', '/icon-192.png', '/icon-512.png', '/manifest.webmanifest', '/theme-init.js']); // 0044 LOW-558-2
    env.setOnline(false);
    expect((await env.nav('/'))._b).toBe(html('a1'));
    expect((await env.get('/assets/index-a1.js'))._b).toBe('js');
    expect((await env.get('/fonts/Pretendard.woff2'))._b).toBe('font');
  });

  it('배포 후 "/" 탐색 성공 시 셸과 새 해시 자산을 갱신 → 옛 셸+새 자산 불일치 없음', async () => {
    const site: Record<string, string> = { '/': html('a1'), '/assets/index-a1.js': 'js1', '/assets/index-a1.css': '', '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p' };
    const env = setup(site);
    await env.run('install');
    site['/'] = html('b2'); site['/assets/index-b2.js'] = 'js2'; site['/assets/index-b2.css'] = '';
    await env.nav('/');
    env.setOnline(false);
    expect((await env.nav('/'))._b).toBe(html('b2'));
    expect((await env.get('/assets/index-b2.js'))._b).toBe('js2');
  });

  it('"/" 외 탐색은 셸을 덮지 않고, /api·외부 출처·POST는 손대지 않음', async () => {
    const env = setup({ '/': html('a1'), '/assets/index-a1.js': 'js', '/assets/index-a1.css': '', '/pricing': 'P', '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p' });
    await env.run('install');
    await env.nav('/pricing');
    env.setOnline(false);
    expect((await env.nav('/'))._b).toBe(html('a1'));
    expect(await env.run('fetch', { request: { method: 'GET', url: ORIGIN + '/api/x', mode: 'cors' } })).toBeUndefined();
    expect(await env.run('fetch', { request: { method: 'GET', url: 'https://cdn.example/x.js', mode: 'cors' } })).toBeUndefined();
    expect(await env.run('fetch', { request: { method: 'POST', url: ORIGIN + '/assets/a.js', mode: 'cors' } })).toBeUndefined();
  });

  it('/fonts는 캐시 응답 후 백그라운드 갱신(LOW-511-4)', async () => {
    const site: Record<string, string> = { '/': '<link href="/fonts/F.woff2">', '/fonts/F.woff2': 'old', '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p' };
    const env = setup(site);
    await env.run('install');
    site['/fonts/F.woff2'] = 'new';
    expect((await env.get('/fonts/F.woff2'))._b).toBe('old');
    expect((await env.get('/fonts/F.woff2'))._b).toBe('new');
  });

  it('실제 dist 구조: index JS → 워커 → 청크·폰트까지 선캐시, .wasm.bin은 제외', async () => {
    const site: Record<string, string> = {
      '/': html('a1'), '/assets/index-a1.css': '', '/assets/index-a1.js': 'new Worker(new URL("/assets/typst.worker-W.js"))',
      '/assets/typst.worker-W.js': 'import("./global-compiler-G.js");fetch("/assets/typst-compiler-0.7.0.wasm.bin");fetch("/fonts/RepaginateSansKR-Regular.ttf")',
      '/assets/global-compiler-G.js': 'x', '/assets/typst-compiler-0.7.0.wasm.bin': 'BIG', '/fonts/RepaginateSansKR-Regular.ttf': 'f',
      '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p',
    };
    const env = setup(site);
    await env.run('install');
    const keys = [...[...env.store.values()][0].keys()];
    expect(keys).toEqual(expect.arrayContaining(['/assets/typst.worker-W.js', '/assets/global-compiler-G.js', '/fonts/RepaginateSansKR-Regular.ttf']));
    expect(keys).not.toContain('/assets/typst-compiler-0.7.0.wasm.bin');
  });

  it('LOW-520-1: "/" 갱신 중 새 자산 fetch가 끊기면 옛 셸 유지 → 오프라인 재방문 정상', async () => {
    const site: Record<string, string> = { '/': html('a1'), '/assets/index-a1.js': 'js1', '/assets/index-a1.css': '', '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p' };
    const env = setup(site);
    await env.run('install');
    site['/'] = html('b2'); site['/assets/index-b2.js'] = 'js2'; site['/assets/index-b2.css'] = '';
    env.failOn('/assets/index-b2.js');
    await env.nav('/');
    env.setOnline(false);
    expect((await env.nav('/'))._b).toBe(html('a1'));
    expect((await env.get('/assets/index-a1.js'))._b).toBe('js1');
  });

  it('0042 LOW-545-1: 첫 설치 중 자산 fetch가 끊겨도 셸은 저장 → 첫 오프라인 재방문에 셸 응답', async () => {
    const site: Record<string, string> = { '/': html('a1'), '/assets/index-a1.js': 'js1', '/assets/index-a1.css': '', '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p' };
    const env = setup(site);
    env.failOn('/assets/index-a1.js');
    await env.run('install');
    env.setOnline(false);
    expect((await env.nav('/'))._b).toBe(html('a1'));
  });

  it('0047 LOW-549-1: 다른 이름의 옛 캐시에 셸이 있으면 끊긴 갱신 설치는 실패 → 옛 캐시·옛 셸 유지', async () => {
    const site: Record<string, string> = { '/': html('b2'), '/assets/index-b2.js': 'js2', '/assets/index-b2.css': '', '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p' };
    const env = setup(site);
    env.store.set('rp-sw-v0-old', new Map<string, any>([['/', mkRes(html('a1'))]]));
    env.failOn('/assets/index-b2.js');
    await expect(env.run('install')).rejects.toThrow(/install interrupted/);
    expect(env.store.get('rp-sw-v2')?.get('/')).toBeUndefined();
    expect(env.store.get('rp-sw-v0-old')?.get('/')?._b).toBe(html('a1'));
  });

  it('0048 LOW-568-2: 실패한 갱신 설치는 새 캐시(부분 자산 포함)를 남기지 않는다 · 옛 캐시는 그대로', async () => {
    const site: Record<string, string> = { '/': html('b2'), '/assets/index-b2.js': 'js2', '/assets/index-b2.css': '', '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p' };
    const env = setup(site);
    env.store.set('rp-sw-v0-old', new Map<string, any>([['/', mkRes(html('a1'))]]));
    env.failOn('/assets/index-b2.js');
    await expect(env.run('install')).rejects.toThrow(/install interrupted/);
    expect(env.store.has('rp-sw-v2')).toBe(false);
    expect([...env.store.keys()]).toEqual(['rp-sw-v0-old']);
  });

  it('0049 MED-571-1: 동일 VERSION 갱신에서 addAll·fetch(\'/\')가 실패해도 옛 워커의 라이브 캐시(같은 이름)는 그대로', async () => {
    const site: Record<string, string> = { '/': html('a1'), '/assets/index-a1.js': 'js1', '/assets/index-a1.css': '', '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p' };
    for (const fail of ['/icon-512.png', '/']) {
      const env = setup(site);
      await env.run('install');
      const before = env.store.get('rp-sw-v2')!;
      expect(before.get('/')?._b).toBe(html('a1'));
      env.failOn(fail);
      await expect(env.run('install')).rejects.toThrow(/network/);
      expect(env.store.get('rp-sw-v2')).toBe(before);
      expect(before.get('/')?._b).toBe(html('a1'));
      env.setOnline(false);
      const r: any = await env.nav('/');
      expect(r?._b).toBe(html('a1'));
    }
  });

  it('0054 LOW-573-2: 동일 VERSION 갱신에서 fetch(\'/\')가 끊기면 정적 자산도 옛것 그대로(셸·자산 혼합 없음)', async () => {
    const site: Record<string, string> = { '/': html('a1'), '/assets/index-a1.js': 'js1', '/assets/index-a1.css': '', '/manifest.webmanifest': '{"v":1}', '/icon-192.png': 'p', '/icon-512.png': 'p' };
    const env = setup(site);
    await env.run('install');
    const c = env.store.get('rp-sw-v2')!;
    site['/manifest.webmanifest'] = '{"v":2}';
    env.failOn('/');
    await expect(env.run('install')).rejects.toThrow(/network/);
    expect(c.get('/manifest.webmanifest')?._b).toBe('{"v":1}');
    expect(c.get('/')?._b).toBe(html('a1'));
  });

  it('0055 LOW-622-1: 동일 VERSION 갱신에서 \'/\'가 non-ok면 설치는 끝나되 정적 자산·셸 모두 옛것 그대로', async () => {
    const site: Record<string, string> = { '/': html('a1'), '/assets/index-a1.js': 'js1', '/assets/index-a1.css': '', '/manifest.webmanifest': '{"v":1}', '/icon-192.png': 'p', '/icon-512.png': 'p' };
    const env = setup(site);
    await env.run('install');
    const c = env.store.get('rp-sw-v2')!;
    site['/manifest.webmanifest'] = '{"v":2}';
    delete site['/'];
    await env.run('install');
    expect(c.get('/manifest.webmanifest')?._b).toBe('{"v":1}');
    expect(c.get('/')?._b).toBe(html('a1'));
  });

  it('0059 LOW-628-1: VERSION 갱신 설치에서 \'/\'가 non-ok면 설치 실패 → 옛 캐시·옛 셸 유지 · 새 캐시 남지 않음 · 오프라인 재방문 정상', async () => {
    const site: Record<string, string> = { '/assets/index-b2.js': 'js2', '/assets/index-b2.css': '', '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p' };
    const env = setup(site);
    env.store.set('rp-sw-v0-old', new Map<string, any>([['/', mkRes(html('a1'))]]));
    await expect(env.run('install')).rejects.toThrow(/non-ok shell/);
    expect(env.store.has('rp-sw-v2')).toBe(false);
    expect(env.store.get('rp-sw-v0-old')?.get('/')?._b).toBe(html('a1'));
    env.setOnline(false);
    expect((await env.caches.match('/'))?._b).toBe(html('a1'));
  });

  it('0059 LOW-628-1: 첫 설치에서 \'/\'가 non-ok면 기존처럼 설치는 끝남(던지지 않음) · 이후 "/" 탐색 성공 시 셸 저장', async () => {
    const site: Record<string, string> = { '/assets/index-a1.js': 'js1', '/assets/index-a1.css': '', '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p' };
    const env = setup(site);
    await env.run('install');
    expect(env.store.get('rp-sw-v2')?.get('/')).toBeUndefined();
    site['/'] = html('a1');
    await env.nav('/');
    env.setOnline(false);
    expect((await env.nav('/'))._b).toBe(html('a1'));
  });

  it('0049 MED-571-1: 고아 캐시 삭제가 reject해도 원래 install 오류가 그대로 던져진다', async () => {
    const site: Record<string, string> = { '/': html('b2'), '/assets/index-b2.js': 'js2', '/assets/index-b2.css': '', '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p' };
    const env = setup(site);
    env.store.set('rp-sw-v0-old', new Map<string, any>([['/', mkRes(html('a1'))]]));
    env.failOn('/assets/index-b2.js');
    const deleted: string[] = [];
    env.caches.delete = async (n: string) => { deleted.push(n); throw new Error('delete failed'); };
    await expect(env.run('install')).rejects.toThrow(/install interrupted/);
    // 0050 LOW-573-1: 삭제 호출 자체도 단언(마커 경로가 실제로 delete를 부른다)
    expect(deleted).toEqual(['rp-sw-v2']);
  });

  it('0050 LOW-575-1: 런타임 "/" 탐색 중 cacheShell이 던져도 waitUntil이 reject하지 않고 응답은 정상 · 셸 저장 없음', async () => {
    const site: Record<string, string> = { '/': html('b2'), '/assets/index-b2.js': 'js2', '/assets/index-b2.css': '', '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p' };
    const env = setup(site);
    env.store.set('rp-sw-v0-old', new Map<string, any>([['/', mkRes(html('a1'))]]));
    env.failOn('/assets/index-b2.js');
    const r: any = await env.nav('/');
    expect(r?._b).toBe(html('b2'));
    expect(env.store.get('rp-sw-v2')?.get('/')).toBeUndefined();
    expect(env.store.get('rp-sw-v0-old')?.get('/')?._b).toBe(html('a1'));
  });

  it('0058 LOW-577-1: 런타임 셸 저장 실패는 워커 수명당 1회만 경고 · URL 미포함 · 정상 경로는 경고 0', async () => {
    const site: Record<string, string> = { '/': html('b2'), '/assets/index-b2.js': 'js2', '/assets/index-b2.css': '', '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p' };
    const warns: unknown[][] = [];
    const env = setup(site, { console: { warn: (...a: unknown[]) => { warns.push(a); } } });
    env.store.set('rp-sw-v0-old', new Map<string, any>([['/', mkRes(html('a1'))]]));
    env.failOn('/assets/index-b2.js');
    await env.nav('/');
    await env.nav('/');
    expect(warns).toHaveLength(1);
    expect(String(warns[0][0])).not.toMatch(/https?:|\/assets\//);
    const ok = setup({ '/': html('a1'), '/assets/index-a1.js': 'js1', '/assets/index-a1.css': 'css1' }, { console: { warn: (...a: unknown[]) => { warns.push(a); } } });
    await ok.nav('/');
    expect(warns).toHaveLength(1);
  });

  it('0050 LOW-575-1: 런타임 cacheShell 정상 경로는 그대로 셸 저장', async () => {
    const site: Record<string, string> = { '/': html('a1'), '/assets/index-a1.js': 'js1', '/assets/index-a1.css': 'css1', '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p' };
    const env = setup(site);
    await env.nav('/');
    expect(env.store.get('rp-sw-v2')?.get('/')?._b).toBe(html('a1'));
    // 0051 LOW-577-2: 정상 경로에서 셸이 가리키는 자산도 같은 캐시에 함께 저장된다
    expect(env.store.get('rp-sw-v2')?.get('/assets/index-a1.js')?._b).toBe('js1');
    // 0052 LOW-608-1: CSS도 존재가 아닌 본문으로 단언 (JS와 대칭)
    expect(env.store.get('rp-sw-v2')?.get('/assets/index-a1.css')?._b).toBe('css1');
  });

  it('0048 LOW-568-2: 성공한 설치·첫 설치 끊김은 새 캐시를 지우지 않는다', async () => {
    const site: Record<string, string> = { '/': html('a1'), '/assets/index-a1.js': 'js1', '/assets/index-a1.css': '', '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p' };
    const ok = setup(site);
    await ok.run('install');
    expect(ok.store.has('rp-sw-v2')).toBe(true);
    const first = setup(site);
    first.failOn('/assets/index-a1.js');
    await first.run('install');
    expect(first.store.get('rp-sw-v2')?.get('/')?._b).toBe(html('a1'));
  });

  it('0047 LOW-549-1: 다른 캐시에 셸이 없으면(첫 설치) 끊겨도 기존처럼 저장', async () => {
    const site: Record<string, string> = { '/': html('a1'), '/assets/index-a1.js': 'js1', '/assets/index-a1.css': '', '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p' };
    const env = setup(site);
    env.store.set('unrelated', new Map<string, any>([['/x', mkRes('x')]]));
    env.failOn('/assets/index-a1.js');
    await env.run('install');
    expect(env.store.get('rp-sw-v2')?.get('/')?._b).toBe(html('a1'));
  });

  it('LOW-520-1: 셸 put은 자산 put 뒤', async () => {
    const site: Record<string, string> = { '/': html('a1'), '/assets/index-a1.js': 'js1', '/assets/index-a1.css': '', '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p' };
    const env = setup(site);
    await env.run('install');
    const order: string[] = [];
    const c = [...env.store.values()][0];
    const origSet = c.set.bind(c);
    c.set = (k: string, v: any) => { order.push(k); return origSet(k, v); };
    site['/'] = html('b2'); site['/assets/index-b2.js'] = 'js2'; site['/assets/index-b2.css'] = '';
    await env.nav('/');
    expect(order[order.length - 1]).toBe('/');
    expect(order.indexOf('/assets/index-b2.js')).toBeGreaterThan(-1);
  });

  it('LOW-520-2: 같은 회차 안 중복 URL은 한 번만 fetch', async () => {
    const site: Record<string, string> = {
      '/': html('a1'), '/assets/index-a1.css': 'url(/fonts/F.woff2)', '/assets/index-a1.js': 'fetch("/fonts/F.woff2")',
      '/fonts/F.woff2': 'f', '/manifest.webmanifest': '{}', '/icon-192.png': 'p', '/icon-512.png': 'p',
    };
    const env = setup(site);
    await env.run('install');
    expect(env.fetched().filter((p: string) => p === '/fonts/F.woff2')).toHaveLength(1);
  });
});
