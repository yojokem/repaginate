import { describe, expect, it } from 'vitest';
// @ts-expect-error .mjs 빌드 스크립트(타입 선언 없음)
import { runtimePackages, disallowed, buildNotices, APPENDIX_MARK } from '../../scripts/lib/notices.mjs';

const lock = {
  packages: {
    '': { name: 'repaginate' },
    'node_modules/a': { version: '1.0.0', license: 'Apache-2.0' },
    'node_modules/b': { version: '2.0.0', license: 'Apache-2.0' },
    'node_modules/c': { version: '3.0.0', license: 'ISC' },
    'node_modules/vite': { version: '6.0.0', license: 'MIT', dev: true },
    'node_modules/x/node_modules/d': { version: '0.1.0', license: 'GPL-3.0' },
  },
};

describe('THIRD_PARTY_NOTICES 부록 (497 ⑥)', () => {
  it('런타임 패키지만, 중첩 경로는 이름만', () => {
    const names = runtimePackages(lock).map((p: { name: string }) => p.name);
    expect(names).toEqual(['a', 'b', 'c', 'd']);
  });
  it('허용 목록 밖 라이선스 검출', () => {
    expect(disallowed(runtimePackages(lock)).map((p: { name: string }) => p.name)).toEqual(['d']);
  });
  it('같은 라이선스 원문 1회, 원문 없는 패키지는 같은 라이선스 원문 공유', () => {
    const pkgs = runtimePackages(lock).filter((p: { name: string }) => p.name !== 'd');
    const texts = new Map([['a', 'APACHE TEXT'], ['c', 'ISC TEXT']]);
    const { text, missing } = buildNotices('BASE\n', pkgs, texts);
    expect(missing).toEqual([]);
    expect(text.match(/APACHE TEXT/g)).toHaveLength(1);
    expect(text).toContain('- b@2.0.0 (Apache-2.0)');
    expect(text).toContain('applies to: a, b');
  });
  it('원문 누락 보고', () => {
    const pkgs = runtimePackages(lock).filter((p: { name: string }) => p.name === 'c');
    expect(buildNotices('BASE', pkgs, new Map()).missing).toEqual(['c']);
  });
  it('멱등: 두 번 붙여도 부록 1개', () => {
    const pkgs = runtimePackages(lock).filter((p: { name: string }) => p.name === 'c');
    const texts = new Map([['c', 'ISC TEXT']]);
    const once = buildNotices('BASE\n', pkgs, texts).text;
    const twice = buildNotices(once, pkgs, texts).text;
    expect(twice).toBe(once);
    expect(twice.split(APPENDIX_MARK)).toHaveLength(2);
  });
});
