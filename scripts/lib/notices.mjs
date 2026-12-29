// THIRD_PARTY_NOTICES 빌드 단계 부록 생성 (497 ⑥).
// 입력: package-lock.json의 런타임(dev 아님) 패키지. 출력: public 본문 + 패키지 목록 + 라이선스 원문.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const ALLOWED_LICENSES = new Set(['Apache-2.0', 'MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'OFL-1.1']);
export const APPENDIX_MARK = '--- Bundled npm packages (generated at build) ---';
const LICENSE_FILES = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license', 'COPYING'];

/** package-lock v3 packages 맵에서 런타임 패키지만 이름순으로 반환 */
export function runtimePackages(lock) {
  const out = [];
  for (const [key, meta] of Object.entries(lock.packages ?? {})) {
    if (!key || meta.dev || meta.devOptional) continue;
    const name = key.replace(/^.*node_modules\//, '');
    out.push({ key, name, version: meta.version ?? '', license: meta.license ?? 'UNKNOWN' });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** 허용 목록 밖 라이선스(또는 미기재) 패키지 */
export function disallowed(pkgs) {
  return pkgs.filter((p) => !ALLOWED_LICENSES.has(p.license));
}

export function readLicenseText(root, key) {
  for (const f of LICENSE_FILES) {
    const p = join(root, key, f);
    if (existsSync(p)) return readFileSync(p, 'utf8').trim();
  }
  return null;
}

/**
 * base(public 본문) 뒤에 부록을 붙인다. 같은 라이선스 원문은 1회만 싣는다.
 * 원문 파일이 없는 패키지는 같은 라이선스의 다른 패키지 원문을 참조한다.
 * 기존 부록이 있으면 교체(멱등).
 */
export function buildNotices(base, pkgs, texts) {
  const head = base.split(APPENDIX_MARK)[0].trimEnd();
  const lines = [head, '', APPENDIX_MARK, ''];
  for (const p of pkgs) lines.push(`- ${p.name}@${p.version} (${p.license})`);
  const seen = new Map();
  for (const p of pkgs) {
    const t = texts.get(p.name);
    if (t && !seen.has(p.license)) seen.set(p.license, { name: p.name, text: t });
  }
  for (const [license, { name, text }] of seen) {
    const users = pkgs.filter((p) => p.license === license).map((p) => p.name).join(', ');
    lines.push('', `=== ${license} (applies to: ${users}; text from ${name}) ===`, '', text);
  }
  const missing = pkgs.filter((p) => !seen.has(p.license)).map((p) => p.name);
  return { text: lines.join('\n') + '\n', missing };
}
