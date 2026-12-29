// THIRD_PARTY_NOTICES 빌드 단계 부록 생성 (497 ⑥).
// 입력: package-lock.json의 런타임(dev 아님) 패키지. 출력: public 본문 + 패키지 목록 + 라이선스 원문.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

export const ALLOWED_LICENSES = new Set(['Apache-2.0', 'MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'OFL-1.1']);
export const APPENDIX_MARK = '--- Bundled npm packages (generated at build) ---';
const LICENSE_FILES = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license', 'COPYING'];
const NOTICE_FILES = ['NOTICE', 'NOTICE.md', 'NOTICE.txt'];
// LOW-520-3: 원문 공유는 본문에 저작권자가 없는 Apache-2.0만. MIT·BSD·ISC류는 자기 원문(저작권 문구) 필수.
export const SHARED_TEXT_LICENSES = new Set(['Apache-2.0']);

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

function readFirst(root, key, files) {
  for (const f of files) {
    const p = join(root, key, f);
    if (existsSync(p)) return readFileSync(p, 'utf8').trim();
  }
  return null;
}

export function readLicenseText(root, key) {
  return readFirst(root, key, LICENSE_FILES);
}

/** Apache-2.0 §4(d): 배포물에 NOTICE가 있으면 그 귀속 문구를 재현 (515 LOW-515-2) */
export function readNoticeText(root, key) {
  return readFirst(root, key, NOTICE_FILES);
}

const hash = (t) => createHash('sha256').update(t).digest('hex');

/**
 * base(public 본문) 뒤에 부록을 붙인다. texts·notices 키는 lock key (515 LOW-515-1).
 * 원문은 내용 해시가 같을 때만 1회로 합친다. 저작권 문구가 다른 원문은 각각 싣는다.
 * 원문 파일이 없는 패키지는 Apache-2.0일 때만 같은 라이선스의 다른 원문을 참조하고, 그 밖은 누락으로 보고한다(LOW-520-3).
 * applies to 목록은 name@version (LOW-519-1).
 * 기존 부록이 있으면 교체(멱등).
 */
export function buildNotices(base, pkgs, texts, notices = new Map()) {
  const head = base.split(APPENDIX_MARK)[0].trimEnd();
  const lines = [head, '', APPENDIX_MARK, ''];
  const id = (p) => `${p.name}@${p.version}`;
  for (const p of pkgs) lines.push(`- ${id(p)} (${p.license})`);
  const groups = new Map(); // hash -> { license, text, users[] }
  const covered = new Set();
  for (const p of pkgs) {
    const t = texts.get(p.key);
    if (!t) continue;
    const h = hash(t);
    if (!groups.has(h)) groups.set(h, { license: p.license, text: t, users: [] });
    groups.get(h).users.push(id(p));
    covered.add(p.license);
  }
  const canShare = (p) => SHARED_TEXT_LICENSES.has(p.license) && covered.has(p.license);
  const missing = pkgs.filter((p) => !texts.has(p.key) && !canShare(p)).map(id); // 0040 LOW-541-1: name@version
  for (const p of pkgs) {
    if (texts.has(p.key) || !canShare(p)) continue;
    const g = [...groups.values()].find((x) => x.license === p.license);
    g.users.push(`${id(p)} (no own file)`);
  }
  for (const { license, text, users } of groups.values()) {
    lines.push('', `=== ${license} (applies to: ${users.join(', ')}) ===`, '', text);
  }
  for (const p of pkgs) {
    const n = notices.get(p.key);
    if (n) lines.push('', `=== NOTICE (${p.name}) ===`, '', n);
  }
  return { text: lines.join('\n') + '\n', missing };
}
