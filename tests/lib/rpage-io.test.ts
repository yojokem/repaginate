import { describe, it, expect } from 'vitest';
import {
  MAX_BYTES,
  MAX_FILE_BYTES,
  INVALID_RPAGE_MESSAGE,
  FILE_TOO_LARGE_MESSAGE,
  VALID_PRESETS,
  parseRpage,
  importLocalFile,
  serializeRpage,
  utf8Bytes,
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
    expect([...VALID_PRESETS].sort()).toEqual(['2col', 'academic', 'book', 'handout', 'outline', 'report']); // 0079: 무료 3 + Pro 3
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

describe('rpage-io 0031 (497 ④ 스키마 v1 · 2 MB · 왕복)', () => {
  it('왕복: serializeRpage → parseRpage 가 preset·markdown·layout 을 보존한다', () => {
    const md = '# 한글 제목\r\n이모지 😀 · 탭\t· 따옴표 "x" · 역슬래시 \\';
    const json = serializeRpage('report', md, { marginMm: 15, fontPt: 10.5 });
    const obj = JSON.parse(json);
    expect(obj).toMatchObject({ schemaVersion: 1, app: 'repaginate', preset: 'report', markdown: md });
    expect(typeof obj.updatedAt).toBe('string');
    expect(parseRpage(json)).toEqual({
      preset: 'report',
      markdown: md,
      forwardCompat: false,
      layout: { marginMm: 15, fontPt: 10.5 },
    });
  });

  it('왕복: 유효하지 않은 layout 은 저장하지 않는다', () => {
    const json = serializeRpage('2col', 'x', { marginMm: 13, fontPt: 10 } as never);
    expect(JSON.parse(json).layout).toBeUndefined();
  });

  it('utf8Bytes 는 한글 3 B · 이모지 4 B 로 센다', () => {
    expect(utf8Bytes('가')).toBe(3);
    expect(utf8Bytes('😀')).toBe(4);
  });

  it('serializeRpage: 직렬화 2 MB 초과는 거부한다', () => {
    expect(() => serializeRpage('2col', 'a'.repeat(MAX_BYTES))).toThrow(FILE_TOO_LARGE_MESSAGE);
  });

  it('parseRpage: 문자열 입력도 2 MB 초과는 거부한다', () => {
    expect(() => parseRpage(' '.repeat(MAX_BYTES + 1))).toThrow(FILE_TOO_LARGE_MESSAGE);
  });

  it('UTF-8 BOM 이 붙은 .rpage·.md 를 읽는다', async () => {
    expect(parseRpage('\uFEFF' + rpageJson()).markdown).toBe('# 제목\n본문');
    const md = new File(['\uFEFF# 노트'], '노트.md');
    await expect(importLocalFile(md)).resolves.toEqual({ markdown: '# 노트' });
  });

  it('importLocalFile: .rpage 의 유효한 layout 을 돌려준다', async () => {
    const f = new File([rpageJson({ layout: { marginMm: 20, fontPt: 9.5 } })], 'a.RPAGE');
    await expect(importLocalFile(f)).resolves.toEqual({
      preset: '2col',
      markdown: '# 제목\n본문',
      layout: { marginMm: 20, fontPt: 9.5 },
    });
  });

  it('importLocalFile: 정확히 2 MB 는 허용, 1 B 초과는 거부 (경계)', async () => {
    const exact = new File([new Uint8Array(MAX_BYTES).fill(0x61)], 'edge.txt');
    await expect(importLocalFile(exact)).resolves.toMatchObject({ markdown: expect.any(String) });
    const over = new File([new Uint8Array(MAX_BYTES + 1).fill(0x61)], 'edge.txt');
    await expect(importLocalFile(over)).rejects.toThrow(FILE_TOO_LARGE_MESSAGE);
  });

  it.each([
    ['배열 루트', '[]'],
    ['null 루트', 'null'],
    ['schemaVersion 문자열', rpageJson({ schemaVersion: '1' })],
    ['schemaVersion NaN 대체(null)', rpageJson({ schemaVersion: null })],
    ['markdown 숫자', rpageJson({ markdown: 3 })],
    ['빈 문자열', ''],
  ])('스키마 v1 위반(%s)은 안내 문구로 거부한다', (_n, json) => {
    expect(() => parseRpage(json)).toThrow(INVALID_RPAGE_MESSAGE);
  });
});

describe('0032 errors 엣지 (LOW-510-1 · LOW-511-3)', () => {
  it('저장 실패 문구: 2 MB 초과는 전용 문구, 그 밖은 일반 문구, 둘 다 원문 보존 명시', async () => {
    const m = await import('../../src/lib/rpage-io');
    expect(m.saveFailMessage(new Error(m.FILE_TOO_LARGE_MESSAGE))).toBe(m.SAVE_TOO_LARGE_MESSAGE);
    expect(m.saveFailMessage(new Error('x'))).toBe(m.SAVE_FAILED_MESSAGE);
    expect(m.saveFailMessage('x')).toBe(m.SAVE_FAILED_MESSAGE);
    expect(m.SAVE_TOO_LARGE_MESSAGE).toContain('원문은 그대로');
    expect(m.SAVE_TOO_LARGE_MESSAGE).not.toContain('64');
  });

  it('1.5 MB 깨진 바이트 .rpage → 크기 문구가 아니라 INVALID_RPAGE', async () => {
    const m = await import('../../src/lib/rpage-io');
    const bytes = new Uint8Array(1_500_000).fill(0xff);
    const file = new File([bytes], 'broken.rpage');
    expect(file.size).toBeLessThanOrEqual(2 * 1024 * 1024);
    await expect(m.importLocalFile(file)).rejects.toThrow(m.INVALID_RPAGE_MESSAGE);
  });

  it('문자열 진입점의 2 MB 상한은 유지', async () => {
    const m = await import('../../src/lib/rpage-io');
    expect(() => m.parseRpage('a'.repeat(2 * 1024 * 1024 + 1))).toThrow(m.FILE_TOO_LARGE_MESSAGE);
  });
});
