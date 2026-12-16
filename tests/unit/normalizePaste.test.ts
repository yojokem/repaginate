import { describe, it, expect } from 'vitest';
import { normalizePaste } from '../../src/normalizePaste';

describe('normalizePaste', () => {
  it('NFD 자모를 NFC로 합친다', () => {
    const nfd = '한글 문서'.normalize('NFD');
    expect(normalizePaste(nfd)).toBe('한글 문서');
  });

  it('U+2500(─)을 U+2014(—)로 치환한다', () => {
    expect(normalizePaste('가─나')).toBe('가—나');
  });

  it('가운데점 U+00B7은 그대로 둔다', () => {
    expect(normalizePaste('가·나')).toBe('가·나');
  });

  it('NBSP(U+00A0)는 유지한다 (64번 11자 목록)', () => {
    expect(normalizePaste('A\u00A0B')).toBe('A\u00A0B');
  });

  it.each(['■', '□', '▲', '▶', '○', '●', '（', '）', '～'])(
    '공문서 기호 %s는 손실 없이 통과한다',
    (ch) => expect(normalizePaste(`x${ch}y`)).toBe(`x${ch}y`)
  );

  it('이미 NFC인 입력은 바꾸지 않는다(멱등)', () => {
    const s = '정리 — 2단·개조식';
    expect(normalizePaste(normalizePaste(s))).toBe(normalizePaste(s));
  });

  // P1 백로그(12/18 이후 결정): U+2501·2502, ㈜, ≒, ⑴, ㉮ 확장 치환표 → it.todo
  it.todo('P1 확장 치환표 6종');

  // CB4-a ②안 (73-클로드B §2-2): 구간 NFC이므로 호환 한자는 원형 보존
  it('호환 한자 U+F95C(樂)는 원형 보존한다 (CB4-a ②안)', () => {
    expect(normalizePaste('\u97F3\uF95C')).toBe('\u97F3\uF95C');
  });

  it('호환 한자 옆 NFD 한글은 NFC로 합친다', () => {
    expect(normalizePaste('\uF95C' + '법령'.normalize('NFD'))).toBe('\uF95C법령');
  });

  it('음절+종성 자모(LV+T)를 합친다', () => {
    expect(normalizePaste('가\u11A8')).toBe('각');
  });
});
