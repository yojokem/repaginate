import { describe, expect, it } from 'vitest';
import { findHeadingCandidates, headingLevelOf } from '../../src/ui/import-report';

// 0146 (OBS-1065-1): 명사 어말 '요'·'다'를 서술 종결어미로 오판하지 않기.
describe('0146 heading noun endings', () => {
  it('keeps short noun titles that end like a verb ending', () => {
    expect(headingLevelOf('1. 개요')).toBe(2);
    expect(headingLevelOf('2. 필요')).toBe(2);
    expect(headingLevelOf('제2장 개요')).toBe(1);
    expect(headingLevelOf('1.2 연구 개요')).toBe(3);
  });

  it('still rejects sentence-like lines without a final period', () => {
    for (const no of [
      '1. 회의를 진행했다',
      '1. 이것은 문장입니다',
      '2. 준비해요',
      '3. 안내드려요',
      '4. 확인함',
      '5. 자료 없음',
      '6. 곧 시작된다',
      '7. 이것이 핵심이다',
    ]) expect(headingLevelOf(no)).toBe(0);
  });

  // 0146-2 (MED-1072-1): 평서형 '…다' 줄은 옛 필터처럼 계속 제외.
  it('keeps rejecting plain declarative -다 lines', () => {
    for (const no of [
      '1. 검토가 필요하다',
      '2. 예산이 많다',
      '3. 결과가 좋다',
      '8. 자료를 본다',
      '9. 학교에 간다',
      '11. 비가 온다',
    ]) expect(headingLevelOf(no)).toBe(0);
    expect(headingLevelOf('2. 가요')).toBe(2);
  });

  it('finds 1. 개요 as a standalone candidate in imported text', () => {
    const md = ['제1장 시작', '', '1. 개요', '', '본문 첫 문단입니다.'].join('\n');
    expect(findHeadingCandidates(md)).toEqual([0, 2]);
  });
});
