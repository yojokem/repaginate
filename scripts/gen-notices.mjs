// 빌드 후 dist/THIRD_PARTY_NOTICES.txt에 런타임 npm 패키지 목록과 라이선스 원문을 붙인다.
// 허용 목록 밖 라이선스나 원문 누락이 있으면 빌드 실패.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { runtimePackages, disallowed, readLicenseText, readNoticeText, buildNotices } from './lib/notices.mjs';

const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const pkgs = runtimePackages(lock);
const bad = disallowed(pkgs);
if (bad.length) {
  console.error('[FAIL] 허용 목록 밖 런타임 라이선스: ' + bad.map((p) => `${p.name}(${p.license})`).join(', '));
  process.exit(1);
}
const texts = new Map();
const notices = new Map();
for (const p of pkgs) {
  const t = readLicenseText('.', p.key);
  if (t) texts.set(p.key, t);
  const n = readNoticeText('.', p.key);
  if (n) notices.set(p.key, n);
}
const target = 'dist/THIRD_PARTY_NOTICES.txt';
const base = readFileSync(existsSync(target) ? target : 'public/THIRD_PARTY_NOTICES.txt', 'utf8');
const { text, missing } = buildNotices(base, pkgs, texts, notices);
if (missing.length) {
  console.error('[FAIL] 라이선스 원문 없음: ' + missing.join(', '));
  process.exit(1);
}
writeFileSync(target, text);
console.log(`[PASS] THIRD_PARTY_NOTICES: 런타임 패키지 ${pkgs.length}개 · 원문 ${texts.size}건 · NOTICE ${notices.size}건 부록.`);
