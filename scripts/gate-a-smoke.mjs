const base = process.argv[2]?.replace(/\/$/, '');
if (!base || !/^https?:\/\//.test(base)) {
  console.error('사용법: node scripts/gate-a-smoke.mjs https://<preview>.repaginate.pages.dev');
  process.exit(1);
}

const checks = [];
const assert = (name, ok, detail = '') => checks.push({ name, ok: Boolean(ok), detail });

// 1) 루트 HTML & 보안 헤더 (CSP wasm-unsafe-eval · nosniff)
const root = await fetch(`${base}/`);
const csp = root.headers.get('content-security-policy') ?? '';
assert('GET / 200', root.status === 200, `status=${root.status}`);
assert('CSP wasm-unsafe-eval', csp.includes("'wasm-unsafe-eval'"), csp.slice(0, 80));
assert('CSP worker-src blob:', csp.includes('worker-src') && csp.includes('blob:'));
assert('X-Content-Type-Options nosniff', root.headers.get('x-content-type-options') === 'nosniff');

// 2) WASM 바이너리: 200 · <= 25 MiB · immutable · N8 매직 바이트(1f 8b 또는 \0asm)
const wasm = await fetch(`${base}/assets/typst-compiler-0.7.0.wasm.bin`);
const buf = new Uint8Array(await wasm.arrayBuffer());
const isGzip = buf[0] === 0x1f && buf[1] === 0x8b;
const isRawWasm = buf[0] === 0x00 && buf[1] === 0x61 && buf[2] === 0x73 && buf[3] === 0x6d;
assert('WASM bin 200', wasm.status === 200, `bytes=${buf.byteLength}`);
assert('WASM <= 25 MiB', buf.byteLength > 0 && buf.byteLength <= 25 * 1024 * 1024, `${(buf.byteLength / 1048576).toFixed(2)} MiB`);
assert('WASM N8 magic bytes (gzip or raw)', isGzip || isRawWasm, `head=${Array.from(buf.slice(0, 4)).map((b) => b.toString(16)).join(' ')}`);
assert('WASM immutable cache', (wasm.headers.get('cache-control') ?? '').includes('immutable'));

// 3) 필수 폰트 2종 (/fonts/) & 정적 고지문 (#305)
for (const path of [
  '/fonts/RepaginateSansKR-Regular.ttf',
  '/fonts/RepaginateSansKR-Bold.ttf',
  '/privacy.html',
  '/terms.html',
]) {
  const res = await fetch(`${base}${path}`);
  assert(`GET ${path} 200`, res.status === 200, `status=${res.status}`);
}

const failed = checks.filter((c) => !c.ok);
for (const c of checks) {
  console.log(`${c.ok ? '[PASS]' : '[FAIL]'} ${c.name}${c.detail ? ` (${c.detail})` : ''}`);
}
process.exit(failed.length ? 1 : 0);
