// 0130: 버전 기록 줄은 24시간부터 'N일 전'으로 적는다 (무료 · 게이트 없음 · 문구 신설 없음).
import { describe, expect, it } from 'vitest';
import { historyRowText, type HistoryRow } from '../../src/ui/history-panel';

const H = 3_600_000;
const row = (over: Partial<HistoryRow> = {}): HistoryRow => ({ id: 'a', createdAt: 0, preset: '2col', bytes: 3, added: 2, removed: 1, ...over });

describe('0130 historyRowText days', () => {
  it('keeps hours below 24', () => {
    expect(historyRowText(row(), 23 * H + 59 * 60_000)).toBe('23시간 전 · +2 -1줄');
  });
  it('switches to days at 24 hours and floors', () => {
    expect(historyRowText(row(), 24 * H)).toBe('1일 전 · +2 -1줄');
    expect(historyRowText(row(), 47 * H)).toBe('1일 전 · +2 -1줄');
    expect(historyRowText(row({ label: '첫 기록' }), 48 * H)).toBe('첫 기록 · 2일 전 · +2 -1줄');
  });
});
