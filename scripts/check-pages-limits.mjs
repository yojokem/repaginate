import { existsSync, readdirSync, statSync } from 'node:fs';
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
