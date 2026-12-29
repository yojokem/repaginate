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
    const texts = new Map([['node_modules/a', 'APACHE TEXT'], ['node_modules/c', 'ISC TEXT']]);
    const { text, missing } = buildNotices('BASE\n', pkgs, texts);
    expect(missing).toEqual([]);
    expect(text.match(/APACHE TEXT/g)).toHaveLength(1);
    expect(text).toContain('- b@2.0.0 (Apache-2.0)');
    expect(text).toContain('applies to: a@1.0.0, b@2.0.0 (no own file)');
  });
  it('원문 누락 보고', () => {
    const pkgs = runtimePackages(lock).filter((p: { name: string }) => p.name === 'c');
    expect(buildNotices('BASE', pkgs, new Map()).missing).toEqual(['c@3.0.0']);
  });
  it('멱등: 두 번 붙여도 부록 1개', () => {
    const pkgs = runtimePackages(lock).filter((p: { name: string }) => p.name === 'c');
    const texts = new Map([['node_modules/c', 'ISC TEXT']]);
    const once = buildNotices('BASE\n', pkgs, texts).text;
    const twice = buildNotices(once, pkgs, texts).text;
    expect(twice).toBe(once);
    expect(twice.split(APPENDIX_MARK)).toHaveLength(2);
  });
  it('LOW-515-1: 같은 MIT라도 저작권 문구가 다르면 각각 실림', () => {
    const pkgs = [
      { key: 'node_modules/m1', name: 'm1', version: '1', license: 'MIT' },
      { key: 'node_modules/m2', name: 'm2', version: '1', license: 'MIT' },
    ];
    const texts = new Map([['node_modules/m1', 'MIT (c) Alice'], ['node_modules/m2', 'MIT (c) Bob']]);
    const { text } = buildNotices('B', pkgs, texts);
    expect(text).toContain('(c) Alice');
    expect(text).toContain('(c) Bob');
  });
  it('LOW-515-1: 원문이 같으면 1회로 합침, 중첩 중복 이름도 lock key로 구분', () => {
    const pkgs = [
      { key: 'node_modules/p', name: 'p', version: '2', license: 'MIT' },
      { key: 'node_modules/x/node_modules/p', name: 'p', version: '1', license: 'MIT' },
    ];
    const texts = new Map([['node_modules/p', 'SAME'], ['node_modules/x/node_modules/p', 'SAME']]);
    const { text } = buildNotices('B', pkgs, texts);
    expect(text.match(/SAME/g)).toHaveLength(1);
  });
  it('LOW-515-2: NOTICE 원문 재현', () => {
    const pkgs = [{ key: 'node_modules/a', name: 'a', version: '1', license: 'Apache-2.0' }];
    const { text } = buildNotices('B', pkgs, new Map([['node_modules/a', 'APACHE']]), new Map([['node_modules/a', 'Copyright Foo NOTICE']]));
    expect(text).toContain('=== NOTICE (a) ===');
    expect(text).toContain('Copyright Foo NOTICE');
  });
  it('LOW-520-3: MIT·BSD·ISC는 원문 공유 불가 → 자기 원문 없으면 누락', () => {
    const pkgs = [
      { key: 'node_modules/m1', name: 'm1', version: '1.0.0', license: 'MIT' },
      { key: 'node_modules/m2', name: 'm2', version: '2.0.0', license: 'MIT' },
      { key: 'node_modules/s1', name: 's1', version: '1.0.0', license: 'BSD-3-Clause' },
      { key: 'node_modules/s2', name: 's2', version: '1.0.0', license: 'BSD-3-Clause' },
    ];
    const texts = new Map([['node_modules/m1', 'MIT (c) A'], ['node_modules/s1', 'BSD (c) B']]);
    const { text, missing } = buildNotices('B', pkgs, texts);
    expect(missing).toEqual(['m2@2.0.0', 's2@1.0.0']);
    expect(text).not.toContain('no own file');
  });
  it('LOW-519-1: applies to 목록은 name@version', () => {
    const pkgs = [{ key: 'node_modules/c', name: 'c', version: '3.0.0', license: 'ISC' }];
    const { text } = buildNotices('B', pkgs, new Map([['node_modules/c', 'ISC TEXT']]));
    expect(text).toContain('=== ISC (applies to: c@3.0.0) ===');
  });
  it('LOW-541-1: 누락 목록도 name@version (같은 이름 다른 버전 구분)', () => {
    const pkgs = [
      { key: 'node_modules/p', name: 'p', version: '2.0.0', license: 'MIT' },
      { key: 'node_modules/x/node_modules/p', name: 'p', version: '1.0.0', license: 'MIT' },
    ];
    const { missing } = buildNotices('B', pkgs, new Map([['node_modules/p', 'MIT (c) P']]));
    expect(missing).toEqual(['p@1.0.0']);
  });
});
