/* Repaginate service worker (0030 · 497 ④ PWA · 498 §3 · 0032 MED-511-1 · 0036 LOW-520-1/2).
 * 원문·PDF는 캐시하지 않는다(업로드 0 · Zero-PII). 같은 출처 GET 정적 자산만 다룬다.
 * - 탐색(navigation): 네트워크 우선, 실패 시 캐시된 "/" 셸. "/" 탐색이 성공하면 셸과 그 셸이 가리키는 자산을 갱신.
 * - install: "/" 셸 HTML → CSS·JS(워커 포함)를 따라 같은 출처 /assets/* · /fonts/*를 미리 캐시(첫 방문 자산 누락 방지, 최대 40개, .wasm 제외).
 * - /assets/*: 해시·immutable → 캐시 우선. /fonts/*: 고정 파일명 → stale-while-revalidate(LOW-511-4).
 * - 그 밖(/api, Functions, 외부 출처, POST): 손대지 않음.
 */
const VERSION = 'rp-sw-v2';
// 0044 LOW-558-2: /theme-init.js(첫 페인트 테마)도 셸 정적 자산. 이 목록은 아래 fetch에서 stale-while-revalidate로 응답한다.
const SHELL_STATIC = ['/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/theme-init.js'];
const HTML_RE = /(?:src|href)=["'](\/(?:assets|fonts)\/[^"'?#\s]+)["']/g;
const CSS_URL_RE = /url\(\s*["']?(\/(?:assets|fonts)\/[^"')?#\s]+)["']?\s*\)/g;
// JS 안의 "/assets/x" · "/fonts/x" · "./x.js"(같은 /assets/ 기준) 문자열. 워커·지연 청크를 따라간다.
const JS_RE = /["'`]((?:\/(?:assets|fonts)\/|\.\/)[A-Za-z0-9._-]+)["'`]/g;
const MAX_PRECACHE = 40;
let shellSaveFails = 0; // 0058 LOW-577-1: 런타임 셸 저장 실패 횟수(관측용, 첫 1회만 console.warn)
// 대형 엔진 바이너리는 install에서 받지 않는다(첫 방문 이중 다운로드 방지). 제어 중 재방문에서 런타임 캐시.
const SKIP_PRECACHE = /\.wasm(?:\.bin)?$/;

function collect(re, text, base) {
  const out = new Set();
  for (const m of text.matchAll(re)) {
    const u = m[1].startsWith('./') ? base + m[1].slice(2) : m[1];
    if (u.startsWith('/assets/') || u.startsWith('/fonts/')) out.add(u);
  }
  return [...out];
}

/** "/" 셸 응답을 저장하고, 셸 HTML → CSS·JS(워커 포함)가 가리키는 같은 출처 자산을 선캐시한다. */
async function cacheShell(c, res) {
  if (!res || !res.ok || res.type !== 'basic') return;
  const html = await res.clone().text();
  const seen = new Set();
  let broken = false;
  let queue = collect(HTML_RE, html, '/assets/');
  while (queue.length && seen.size < MAX_PRECACHE) {
    const next = [];
    // LOW-520-2: 한 회차 안 중복 URL은 Set으로 한 번만 fetch·put
    const batch = [...new Set(queue)].filter((u) => !seen.has(u) && !SKIP_PRECACHE.test(u)).slice(0, MAX_PRECACHE - seen.size);
    await Promise.all(batch.map(async (u) => {
      seen.add(u);
      try {
        const r = await fetch(u);
        if (!r.ok || r.type !== 'basic') return;
        if (u.endsWith('.js') || u.endsWith('.css')) {
          const t = await r.clone().text();
          next.push(...collect(u.endsWith('.css') ? CSS_URL_RE : JS_RE, t, '/assets/'));
        }
        await c.put(u, r);
      } catch { broken = true; /* 네트워크 끊김: 자산은 건너뛰고 셸 교체도 보류 */ }
    }));
    queue = next;
  }
  // LOW-520-1: 셸은 자산 루프가 끝난 뒤, 네트워크 끊김이 없었을 때만 저장. 끊기면 옛 셸(옛 자산과 짝)이 남는다.
  // 0042 LOW-545-1: 이 캐시에 옛 셸이 없으면(첫 설치) 끊겨도 셸은 저장한다. 셸 없이 실패하는 것보다 낫다.
  // 0047 LOW-549-1: 옛 셸 판정은 이 캐시만이 아니라 전 캐시(caches.match)로 본다. VERSION을 올린 갱신 설치에서
  // 끊기면 새 캐시엔 셸이 없지만 옛 캐시엔 있다 → 설치를 실패시켜 옛 워커·옛 캐시를 그대로 둔다(activate가 지우지 않게).
  if (!broken) { await c.put('/', res); return; }
  if (await c.match('/')) return;
  if (await caches.match('/')) {
    const e = new Error('rp-sw: update install interrupted; keeping previous worker');
    e.rpOrphan = true; // 0049 MED-571-1: 이 캐시엔 셸이 없음이 확인된 경우만 install catch가 지운다
    throw e;
  }
  await c.put('/', res);
}

/** 0059 LOW-628-1: "/"가 non-ok·비basic인 설치. 이 캐시에 셸이 있으면(동일 VERSION) 옛것 그대로 끝낸다.
 * 이 캐시엔 없고 다른 캐시에 있으면(VERSION 갱신) 설치를 실패시켜 activate가 옛 캐시를 지우지 않게 한다(rpOrphan 재사용).
 * 어느 캐시에도 셸이 없으면(첫 설치) 기존처럼 끝낸다(다음 "/" 탐색이 셸을 저장). */
async function keepPrevious(c) {
  if (await c.match('/')) return;
  if (await caches.match('/')) {
    const e = new Error('rp-sw: update install got non-ok shell; keeping previous worker');
    e.rpOrphan = true;
    throw e;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      // 0054 LOW-573-2: "/"를 먼저 받는다. 그 fetch가 끊기면 addAll 전이라 같은 이름 캐시의 정적 자산도 옛것 그대로(혼합 상태 없음).
      // 0055 LOW-622-1: "/"가 non-ok·비basic이면 cacheShell이 셸을 안 바꾸므로 addAll도 건너뛴다(정적 자산만 새것인 혼합 방지).
      .then((c) => fetch('/', { cache: 'no-cache' }).then((r) => (r && r.ok && r.type === 'basic' ? c.addAll(SHELL_STATIC).then(() => cacheShell(c, r)) : keepPrevious(c))))
      // 0048 LOW-568-2: 끊긴 갱신 설치가 실패하면 이번 설치가 채운 새 캐시를 지운다(고아 캐시 방지).
      // 0049 MED-571-1: 지우는 건 cacheShell이 rpOrphan을 단 경우(이 캐시에 셸 없음 확인)만. 동일 VERSION 갱신에서
      // addAll·fetch('/')가 실패하면 같은 이름의 캐시가 옛 워커의 라이브 캐시이므로 지우지 않는다.
      // 삭제 자체가 실패해도 원래 오류를 다시 던진다(오류 가림 방지).
      .catch((e) => (e && e.rpOrphan ? caches.delete(VERSION).catch(() => {}) : Promise.resolve()).then(() => { throw e; }))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          // 0050 LOW-575-1: 런타임 셸 갱신에서 cacheShell이 던지면(끊김+이 캐시 셸 없음+다른 캐시 셸 있음) 저장만 건너뛴다.
          // 응답은 이미 돌려줬고 install 전용 실패 신호라 여기선 삼킨다(waitUntil 미처리 reject 방지).
          // 0058 LOW-577-1: 무음 처리 대신 워커 수명당 1회만 경고(URL·본문 없음, Zero-PII). 응답·재시도 동작은 불변.
          if (url.pathname === '/') event.waitUntil(caches.open(VERSION).then((c) => cacheShell(c, res.clone())).catch(() => { if (++shellSaveFails === 1 && typeof console !== 'undefined') console.warn('rp-sw: runtime shell save skipped'); }));
          return res;
        })
        .catch(() => caches.match('/', { cacheName: VERSION }).then((r) => r || Response.error())),
    );
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(VERSION).then((c) =>
        c.match(req).then((hit) => hit || fetch(req).then((res) => {
          if (res.ok && res.type === 'basic') c.put(req, res.clone());
          return res;
        })),
      ),
    );
    return;
  }

  if (url.pathname.startsWith('/fonts/') || SHELL_STATIC.includes(url.pathname)) {
    event.respondWith(
      caches.open(VERSION).then((c) =>
        c.match(req).then((hit) => {
          const net = fetch(req).then((res) => {
            if (res.ok && res.type === 'basic') c.put(req, res.clone());
            return res;
          });
          if (hit) { event.waitUntil(net.catch(() => undefined)); return hit; }
          return net;
        }),
      ),
    );
  }
});
