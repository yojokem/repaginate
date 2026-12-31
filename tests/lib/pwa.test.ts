import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { offlineMessage, pickLang, registerServiceWorker, OFFLINE_COPY } from '../../src/lib/pwa';

const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
const sw = readFileSync('public/sw.js', 'utf8');
const headers = readFileSync('public/_headers', 'utf8');
const html = readFileSync('index.html', 'utf8');

describe('0030 PWA (498 §3)', () => {
  it('manifest name/short_name = Repaginate 단일 표기, 색상 = 정본 토큰 #FAF8F3', () => {
    expect(manifest.name).toBe('Repaginate');
    expect(manifest.short_name).toBe('Repaginate');
    expect(manifest.theme_color).toBe('#FAF8F3');
    expect(manifest.background_color).toBe('#FAF8F3');
    expect(manifest.display).toBe('standalone');
  });

  it('아이콘 192/512 any + maskable 1종, 파일 존재', () => {
    const sizes = manifest.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}:${i.purpose}`);
    expect(sizes).toEqual(expect.arrayContaining(['192x192:any', '512x512:any', '512x512:maskable']));
    for (const i of manifest.icons) expect(readFileSync(`public${i.src}`).subarray(1, 4).toString()).toBe('PNG');
  });

  it('미출시 기능 표기 0 (427)', () => {
    const text = JSON.stringify(manifest) + JSON.stringify(OFFLINE_COPY);
    expect(text).not.toMatch(/HWP|PPT|마인드맵|mind ?map|E2EE|동기화|\bsync\b|앱스토어|App Store|\bPlay\b/i);
  });

  it('오프라인 문구 498 verbatim', () => {
    expect(offlineMessage('ko')).toBe('오프라인이에요. 원문은 이 기기에 그대로 있어요.');
    expect(offlineMessage('en')).toBe("You're offline. Your text is still on this device.");
    expect(pickLang('ko-KR')).toBe('ko');
    expect(pickLang('en-US')).toBe('en');
    expect(pickLang(undefined)).toBe('en');
  });

  it('SW: GET·같은 출처·/api 제외, 원문 저장소(IndexedDB) 접근 0', () => {
    expect(sw).toContain("req.method !== 'GET'");
    expect(sw).toContain('url.origin !== self.location.origin');
    expect(sw).toContain("startsWith('/api/')");
    expect(sw).not.toMatch(/indexedDB|postMessage|fetch\([^)]*https?:/);
  });

  it('_headers: sw.js no-cache, manifest Content-Type; index.html 링크', () => {
    expect(headers).toMatch(/\/sw\.js\n\s+Cache-Control: no-cache/);
    expect(headers).toMatch(/\/manifest\.webmanifest\n\s+Content-Type: application\/manifest\+json/);
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest"');
  });

  it('_headers: /fonts/* 고정 파일명 = immutable 금지, 재검증 가능 (0064)', () => {
    const fonts = headers.match(/^\/fonts\/\*\n\s+Cache-Control: (.+)$/m);
    expect(fonts?.[1]).toBe('public, max-age=86400, stale-while-revalidate=604800');
    expect(fonts?.[1]).not.toContain('immutable');
  });

  it('registerServiceWorker: dev·미지원·실패 시 false, 운영+지원 시 /sw.js scope /', async () => {
    const calls: unknown[] = [];
    const ok = { serviceWorker: { register: async (u: string, o?: unknown) => { calls.push([u, o]); return {}; } } };
    expect(await registerServiceWorker(ok, false)).toBe(false);
    expect(await registerServiceWorker({}, true)).toBe(false);
    expect(await registerServiceWorker({ serviceWorker: { register: async () => { throw new Error('x'); } } }, true)).toBe(false);
    expect(await registerServiceWorker(ok, true)).toBe(true);
    expect(calls).toEqual([['/sw.js', { scope: '/' }]]);
  });
});
