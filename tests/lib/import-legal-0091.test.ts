// 0091 (894-피클 §8-2 · 888-Gemini#03): .md/.txt 가져오기 경계 + 약관·개인정보 문언과 코드 정합 가드.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { decodePlainText, importLocalFile, parseRpage, MAX_BYTES, FILE_TOO_LARGE_MESSAGE } from '../../src/lib/rpage-io';
import { expectProSwitchIntact } from '../helpers/pro-switch';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const u8 = (...n: number[]) => new Uint8Array(n);

describe('0091 decodePlainText / importLocalFile 경계', () => {
  it('빈 파일은 빈 문자열', async () => {
    expect(decodePlainText(u8())).toBe('');
    await expect(importLocalFile(new File([], 'empty.md'))).resolves.toEqual({ markdown: '' });
  });
  it('CRLF·CR 줄바꿈을 LF로 맞춘다 (.md/.txt)', async () => {
    await expect(importLocalFile(new File(['a\r\nb\rc\n'], 'w.txt'))).resolves.toEqual({ markdown: 'a\nb\nc\n' });
  });
  it('UTF-8 BOM 1개만 제거하고 두 번째는 보존', () => {
    expect(decodePlainText(new TextEncoder().encode('\uFEFF\uFEFF# x'))).toBe('\uFEFF# x');
  });
  it('UTF-16 LE·BE BOM 파일을 읽는다', async () => {
    const le = u8(0xff, 0xfe, 0x5c, 0xd5, 0x23, 0x00); // "한#"
    const be = u8(0xfe, 0xff, 0xd5, 0x5c, 0x00, 0x23);
    expect(decodePlainText(le)).toBe('한#');
    expect(decodePlainText(be)).toBe('한#');
    await expect(importLocalFile(new File([le], 'u16.md'))).resolves.toEqual({ markdown: '한#' });
  });
  it('깨진 UTF-8 바이트는 U+FFFD로 바뀌고 throw 없음', () => {
    expect(decodePlainText(u8(0x41, 0xc3, 0x42))).toBe('A\uFFFDB');
  });
  it('.MD 대문자 확장자도 원문 경로, 2 MB 초과는 읽기 전 거부', async () => {
    await expect(importLocalFile(new File(['# A'], 'NOTE.MD'))).resolves.toEqual({ markdown: '# A' });
    await expect(importLocalFile(new File([new Uint8Array(MAX_BYTES + 1)], 'big.txt'))).rejects.toThrow(FILE_TOO_LARGE_MESSAGE);
  });
  it('.rpage 원문의 CRLF는 왕복 보존(정규화 대상 아님)', () => {
    const json = JSON.stringify({ schemaVersion: 1, app: 'repaginate', preset: '2col', markdown: 'a\r\nb' });
    expect(parseRpage(json).markdown).toBe('a\r\nb');
  });
});

describe('0091 약관·개인정보 문언 정합 가드 (888 §5)', () => {
  const terms = read('../../public/terms.html');
  const privacy = read('../../public/privacy.html');
  it('terms: 폐기 문구 0, 정본 값 포함', () => {
    expect(terms).not.toMatch(/템플릿 팩|template pack/i);
    expect(terms).toContain('14일');
    expect(terms).toContain('Polar.sh');
    expect(terms).toContain('USD $29');
    expect(terms).toContain('14일 이내 이유 없이');
    expect(terms).not.toContain('\u2014');
  });
  it('privacy: functions/e.ts ALLOWED_EVENTS 전부 기재', () => {
    const src = read('../../functions/e.ts');
    const block = src.slice(src.indexOf('ALLOWED_EVENTS'), src.indexOf(']);', src.indexOf('ALLOWED_EVENTS')));
    const events = [...block.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(events.length).toBe(8);
    for (const ev of events) expect(privacy).toContain(ev);
  });
  it('privacy: IndexedDB·localStorage 로컬 저장 고지, 키 원문 미저장 고지', () => {
    expect(privacy).toContain('IndexedDB');
    expect(privacy).toContain('localStorage');
    expect(privacy).toContain('라이선스 키 원문은 저장하지 않음');
    expect(privacy).not.toContain('\u2014');
  });
  it('pro-modal: ENABLE_PRO_UI=false 회귀 가드', () => {
    expectProSwitchIntact();
  });
});
