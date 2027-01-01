// 0152 (1086 §3): LOW-1075-1 요어말 8종 제외 + 0150 잔여 ㉠ TOO_BIG 분할 안내 ㉡ 비 Pro NOT_PRO만.
import { describe, expect, it } from 'vitest';
import { headingLevelOf } from '../../src/ui/import-report';
import { MERGE_MESSAGES, mergeReportMessage } from '../../src/ui/merge-panel';

describe('0152 LOW-1075-1 sentence-final -요 lines', () => {
  it('rejects the 8 polite-ending lines', () => {
    for (const no of [
      '1. 잘 돼요',
      '2. 줘요',
      '3. 있나요',
      '4. 그렇군요',
      '5. 바쁘거든요',
      '6. 온대요',
      '7. 그리고요',
      '8. 오셔요',
    ]) expect(headingLevelOf(no)).toBe(0);
  });
  it('keeps noun headings ending in 요', () => {
    for (const ok of ['1. 개요', '2. 필요', '3. 중요', '4. 수요', '5. 가요']) expect(headingLevelOf(ok)).toBe(2);
  });
});

describe('0152 merge TOO_BIG / NOT_PRO', () => {
  it('TOO_BIG asks to split and keeps 65,536', () => {
    const m = MERGE_MESSAGES.TOO_BIG(2);
    expect(m).toContain('나눠서 올려 주세요.');
    expect(m).toContain('65,536');
  });
  it('non-Pro shows NOT_PRO only', () => {
    expect(mergeReportMessage(MERGE_MESSAGES.NOT_PRO, 1)).toBe(MERGE_MESSAGES.NOT_PRO);
    expect(mergeReportMessage(MERGE_MESSAGES.NOT_PRO, 0)).toBe(MERGE_MESSAGES.NOT_PRO);
  });
  it('keeps 0145-2 mixed and solo behaviour', () => {
    const added = MERGE_MESSAGES.ADDED(2);
    expect(mergeReportMessage(added, 1)).toBe(`${added} ${MERGE_MESSAGES.TOO_BIG(1)}`);
    expect(mergeReportMessage('', 3)).toBe(MERGE_MESSAGES.TOO_BIG(3));
  });
});
