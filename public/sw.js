/* Repaginate service worker (0030 · 497 ④ PWA · 498 §3).
 * 원문·PDF는 캐시하지 않는다(업로드 0 · Zero-PII). 같은 출처 GET 정적 자산만 다룬다.
 * - 탐색(navigation): 네트워크 우선, 실패 시 캐시된 "/" 셸.
 * - /assets/* · /fonts/*: 해시·immutable 자산 → 캐시 우선, 처음 받을 때 저장.
 * - 그 밖(/api, Functions, 외부 출처, POST): 손대지 않음.
 */
const VERSION = 'rp-sw-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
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
      fetch(req).catch(() => caches.match('/', { cacheName: VERSION }).then((r) => r || Response.error())),
    );
    return;
  }

  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/fonts/')) {
    event.respondWith(
      caches.open(VERSION).then((c) =>
        c.match(req).then((hit) => hit || fetch(req).then((res) => {
          if (res.ok && res.type === 'basic') c.put(req, res.clone());
          return res;
        })),
      ),
    );
  }
});
