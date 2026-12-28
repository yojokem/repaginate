import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const MAX_BYTES = 25 * 1024 * 1024;
const walk = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

const files = walk('dist').map((p) => ({ p, size: statSync(p).size }));
const oversized = files.filter((x) => x.size > MAX_BYTES);
const rawWasm = files.filter((x) => x.p.endsWith('.wasm'));

if (oversized.length || rawWasm.length) {
  if (oversized.length) console.error('[FAIL] 25 MiB 초과 파일:', oversized);
  if (rawWasm.length) console.error('[FAIL] dist/ 내 미압축 .wasm 감지:', rawWasm);
  process.exit(1);
}
console.log(`[PASS] dist/ ${files.length}개 파일 모두 <= 25 MiB · raw .wasm 0건 확인.`);

const requireFonts = process.argv.includes('--require-fonts');
const REQUIRED_FONTS = [
  'dist/fonts/RepaginateSansKR-Regular.ttf',
  'dist/fonts/RepaginateSansKR-Bold.ttf',
];
const missingFonts = REQUIRED_FONTS.filter((f) => !existsSync(f));
if (missingFonts.length) {
  const msg = `필수 서브셋 폰트 누락: ${missingFonts.join(', ')}`;
  if (requireFonts) {
    console.error(`[FAIL] ${msg} (배포 중단)`);
    process.exit(1);
  }
  console.warn(`[WARN] ${msg} (CI 클린 빌드 허용 · 배포 시 --require-fonts 필수)`);
}

// MED-292-1 F-3: --require-fonts는 존재 + 바이트 수 + SHA-256 일치(scripts/fonts/fonts.lock.json)까지 검사.
if (requireFonts) {
  const lock = JSON.parse(readFileSync('scripts/fonts/fonts.lock.json', 'utf8'));
  const bad = Object.entries(lock.outputs).flatMap(([name, want]) => {
    const p = `dist/fonts/${name}`;
    const buf = readFileSync(p);
    const sha = createHash('sha256').update(buf).digest('hex');
    return buf.length === want.bytes && sha === want.sha256
      ? []
      : [`${p}: bytes ${buf.length}/${want.bytes}, sha256 ${sha.slice(0, 12)}…/${want.sha256.slice(0, 12)}…`];
  });
  if (bad.length) {
    console.error('[FAIL] 서브셋 폰트 해시 불일치 (배포 중단, scripts/fonts/fetch-and-build.sh로 재생성):', bad);
    process.exit(1);
  }
  console.log('[PASS] 서브셋 폰트 2종 SHA-256 = fonts.lock.json');
}
