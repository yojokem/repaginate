import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const SRC = 'node_modules/@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm';
const OUT_DIR = 'public/assets';
const OUT_FILE = `${OUT_DIR}/typst-compiler-0.7.0.wasm.bin`;
const MAX_BYTES = 24 * 1024 * 1024;

if (!existsSync(SRC)) {
  console.error(`[FAIL] 원본 WASM 미발견: ${SRC}`);
  process.exit(1);
}

mkdirSync(OUT_DIR, { recursive: true });
const gz = gzipSync(readFileSync(SRC), { level: 9 });
if (gz.byteLength > MAX_BYTES) {
  console.error(`[FAIL] 압축 크기 초과: ${(gz.byteLength / 1024 / 1024).toFixed(2)} MiB > 24 MiB`);
  process.exit(1);
}
writeFileSync(OUT_FILE, gz);
console.log(`[PASS] Packed ${OUT_FILE}: ${(gz.byteLength / 1024 / 1024).toFixed(2)} MiB`);
