import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SCAN_DIRS = ['src', 'public', 'tests/golden'];
const TARGET_EXT = /\.(ts|tsx|js|mjs|css|html|typ|json)$/;
const FORBIDDEN_FONTS = /\b(Pretendard|JetBrains\s*Mono)\b/i;
const FORBIDDEN_FONT_PATH = /assets\/fonts/i;
const FORBIDDEN_LEGACY_PRESET = /\b(8\.8pt|9\.8pt|10\.2pt|8\.2pt)\b/;

const walk = (dir) =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((f) => {
        const p = join(dir, f);
        return statSync(p).isDirectory() ? walk(p) : [p];
      })
    : [];

const violations = [];
for (const dir of SCAN_DIRS) {
  for (const file of walk(dir)) {
    if (!TARGET_EXT.test(file) || file.endsWith('THIRD_PARTY_NOTICES.txt')) continue;
    const text = readFileSync(file, 'utf8');
    if (FORBIDDEN_FONTS.test(text)) violations.push(`[FONT-NAME] ${file}: 원본 상표 폰트명 금지 (RepaginateSansKR/Mono 사용)`);
    if (FORBIDDEN_FONT_PATH.test(text)) violations.push(`[FONT-PATH] ${file}: 구 경로 assets/fonts 금지 (public/fonts 사용)`);
    if (file.endsWith('presets.ts') && FORBIDDEN_LEGACY_PRESET.test(text)) {
      violations.push(`[PRESET-LEGACY] ${file}: #289 구 수치 감지 (3fa766f 골든 정본 유지)`);
    }
  }
}

if (violations.length) {
  console.error('[FAIL] Repaginate 계약 위반 감지:\n' + violations.join('\n'));
  process.exit(1);
}
console.log('[PASS] 폰트명(OFL)·폰트경로(/fonts/)·프리셋 정본(3fa766f) 3대 계약 0 위반.');
