import { describe, it, expect } from 'vitest';
import {
  MAX_BYTES,
  MAX_FILE_BYTES,
  INVALID_RPAGE_MESSAGE,
  FILE_TOO_LARGE_MESSAGE,
  VALID_PRESETS,
  parseRpage,
  importLocalFile,
} from '../../src/lib/rpage-io';

const rpageJson = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    schemaVersion: 1,
    app: 'repaginate',
    preset: '2col',
    markdown: '# 제목\n본문',
    updatedAt: '2026-12-20T00:00:00Z',
    ...over,
  });

describe('rpage-io (#282 + #296 정합)', () => {
  it('파일·초안 상한은 2 MB 로 통일돼 있다 (#296)', () => {
    expect(MAX_BYTES).toBe(2 * 1024 * 1024);
    expect(MAX_FILE_BYTES).toBe(MAX_BYTES);
    expect([...VALID_PRESETS].sort()).toEqual(['2col', 'outline', 'report']);
  });

  it('정본 v1 .rpage(schemaVersion·app·preset·markdown)를 읽는다', () => {
    expect(parseRpage(rpageJson())).toEqual({
      preset: '2col',
      markdown: '# 제목\n본문',
      forwardCompat: false,
    });
  });

  it('구버전 #245의 source 필드를 markdown ?? source 로 하위호환한다 (#296)', () => {
    const old = rpageJson({ preset: 'outline', markdown: undefined, source: '옛 본문' });
    expect(parseRpage(old)).toMatchObject({ preset: 'outline', markdown: '옛 본문' });
  });

  it('markdown 과 source 가 모두 있으면 markdown 을 우선한다', () => {
    const both = rpageJson({ markdown: '새 본문', source: '옛 본문' });
    expect(parseRpage(both).markdown).toBe('새 본문');
  });

  it('상위 스키마 버전(>1)은 포워드 호환으로 읽는다 (#245 규칙 3)', () => {
    expect(parseRpage(rpageJson({ schemaVersion: 2 }))).toMatchObject({
      markdown: '# 제목\n본문',
      forwardCompat: true,
    });
  });

  it('알 수 없는 preset 은 2col 로 안전 폴백한다 (#245 규칙 2)', () => {
    expect(parseRpage(rpageJson({ preset: 'unknown' })).preset).toBe('2col');
  });

  it.each([
    ['손상 JSON', '{not json'],
    ['app 불일치', rpageJson({ app: 'other' })],
    ['schemaVersion 누락', rpageJson({ schemaVersion: undefined })],
    ['schemaVersion 0', rpageJson({ schemaVersion: 0 })],
    ['본문 누락', rpageJson({ markdown: undefined })],
  ])('%s 은 안내 문구로 거부한다', (_name, json) => {
    expect(() => parseRpage(json)).toThrow(INVALID_RPAGE_MESSAGE);
  });

  it('importLocalFile: .rpage 는 preset·markdown 을, .md/.txt 는 markdown 만 돌려준다', async () => {
    const rpage = new File([rpageJson()], '노트.rpage', { type: 'application/json' });
    await expect(importLocalFile(rpage)).resolves.toEqual({ preset: '2col', markdown: '# 제목\n본문' });

    const md = new File(['# 노트\n내용'], '노트.md', { type: 'text/markdown' });
    await expect(importLocalFile(md)).resolves.toEqual({ markdown: '# 노트\n내용' });

    const txt = new File(['줄글 본문'], '노트.txt', { type: 'text/plain' });
    await expect(importLocalFile(txt)).resolves.toEqual({ markdown: '줄글 본문' });
  });

  it('importLocalFile: 2 MB 초과 파일은 읽기 전에 거부한다', async () => {
    const big = new File([new Uint8Array(MAX_BYTES + 1)], 'big.rpage');
    await expect(importLocalFile(big)).rejects.toThrow(FILE_TOO_LARGE_MESSAGE);
  });
});
