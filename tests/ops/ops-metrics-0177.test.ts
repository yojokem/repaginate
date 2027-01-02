import { describe, it, expect } from 'vitest';
import {
  aeRowsToDays,
  buildAeSummaryQuery,
  buildOpsCards,
  buildOpsRates,
  buildOpsTable,
  constantTimeEqual,
  formatRate,
  OPS_METRICS,
  sanitizeOpsSummary,
  windowDays,
} from '../../src/ops/ops-metrics';

const TODAY = new Date('2027-01-02T09:00:00Z');

describe('0177 /ops 집계 모듈 (1215 §4 · Zero-PII)', () => {
  it('1. sanitizeOpsSummary: 허용 이벤트·정수·올바른 날짜만 남기고 나머지는 버린다', () => {
    const s = sanitizeOpsSummary({
      configured: true,
      generatedAt: '2027-01-02T09:00:00Z',
      email: 'a@b.c',
      days: [
        { day: '2027-01-02', counts: { page_view: 10, paste_input: '3', ip: 5, user: 'x', sample_load: -1, pdf_export_done: 2.6 } },
        { day: '2027-13-40', counts: { page_view: 99 } },
        { day: '2027-01-01', counts: { page_view: 'abc' } },
        { day: 'x', counts: {} },
      ],
    });
    expect(s.configured).toBe(true);
    expect(s.generatedAt).toBe('2027-01-02T09:00:00.000Z');
    expect(Object.keys(s)).toEqual(['configured', 'generatedAt', 'days']);
    expect(s.days).toEqual([
      { day: '2027-01-01', counts: {} },
      { day: '2027-01-02', counts: { page_view: 10, paste_input: 3, pdf_export_done: 3 } },
    ]);
  });

  it('2. sanitizeOpsSummary: 객체가 아니면 잠긴 빈 요약', () => {
    expect(sanitizeOpsSummary(null)).toEqual({ configured: false, generatedAt: null, days: [] });
    expect(sanitizeOpsSummary('x')).toEqual({ configured: false, generatedAt: null, days: [] });
    expect(sanitizeOpsSummary({ configured: 'true' }).configured).toBe(false);
  });

  it('3. aeRowsToDays: AE SQL 행을 일자별로 묶고 모르는 이벤트는 버린다', () => {
    const days = aeRowsToDays([
      { ev: 'page_view', day: '2027-01-02 00:00:00', c: '7' },
      { ev: 'page_view', day: '2027-01-02 00:00:00', c: 3 },
      { ev: 'sample_load', day: '2027-01-01 00:00:00', c: 2 },
      { ev: 'evil', day: '2027-01-01 00:00:00', c: 9 },
      { ev: 'page_view', day: 'nope', c: 1 },
    ]);
    expect(days).toEqual([
      { day: '2027-01-01', counts: { sample_load: 2 } },
      { day: '2027-01-02', counts: { page_view: 10 } },
    ]);
    expect(aeRowsToDays(undefined)).toEqual([]);
  });

  it('4. buildAeSummaryQuery: 데이터셋 이름 주입 차단 · 기간 상한', () => {
    expect(buildAeSummaryQuery('repaginate_funnel', 14)).toContain("FROM repaginate_funnel WHERE timestamp > NOW() - INTERVAL '14' DAY");
    expect(buildAeSummaryQuery('x; DROP', 14)).toBeNull();
    expect(buildAeSummaryQuery('', 14)).toBeNull();
    expect(buildAeSummaryQuery('d', 999)).toContain("INTERVAL '90' DAY");
    expect(buildAeSummaryQuery('d', 14)).toContain('SUM(_sample_interval)');
  });

  it('5. constantTimeEqual: 같을 때만 true', () => {
    expect(constantTimeEqual('abc', 'abc')).toBe(true);
    expect(constantTimeEqual('abc', 'abd')).toBe(false);
    expect(constantTimeEqual('abc', 'abcd')).toBe(false);
    expect(constantTimeEqual('', 'a')).toBe(false);
  });

  it('6. windowDays: 14일, 오래된 날부터, 오늘로 끝남', () => {
    const d = windowDays(TODAY);
    expect(d).toHaveLength(14);
    expect(d[0]).toBe('2026-12-20');
    expect(d[13]).toBe('2027-01-02');
  });

  it('7. buildOpsCards: 사용 시작 = 붙여넣기 + 샘플 · 오늘/어제 대비 · 7칸 막대 · 14일 기록', () => {
    const s = sanitizeOpsSummary({
      configured: true,
      days: [
        { day: '2027-01-01', counts: { page_view: 4, paste_input: 1 } },
        { day: '2027-01-02', counts: { page_view: 6, paste_input: 2, sample_load: 1, pdf_export_done: 1 } },
        { day: '2026-12-01', counts: { page_view: 1000 } },
      ],
    });
    const cards = buildOpsCards(s, TODAY);
    expect(cards.map((c) => c.id)).toEqual(OPS_METRICS.map((m) => m.id));
    const visits = cards.find((c) => c.id === 'visits')!;
    expect(visits.total).toBe(10); // 창 밖(12-01)은 빠짐
    expect(visits.today).toBe(6);
    expect(visits.deltaText).toBe('어제보다 2 많음');
    expect(visits.spark).toHaveLength(7);
    expect(visits.history[0]).toEqual({ day: '2027-01-02', value: 6 });
    const starts = cards.find((c) => c.id === 'starts')!;
    expect(starts.total).toBe(4);
    expect(cards.find((c) => c.id === 'checkouts')!.deltaText).toBe('어제와 같음');
    expect(cards.map((c) => c.label)).not.toContain('가입');
  });

  it('8. buildOpsRates: 분모 0이면 "-" · 소수 1자리', () => {
    expect(formatRate(1, 3)).toBe('33.3%');
    expect(formatRate(0, 0)).toBe('-');
    const s = sanitizeOpsSummary({ configured: true, days: [{ day: '2027-01-02', counts: { page_view: 4, paste_input: 1 } }] });
    const rates = buildOpsRates(buildOpsCards(s, TODAY));
    expect(rates.find((r) => r.id === 'startRate')!.text).toBe('25.0%');
    expect(rates.find((r) => r.id === 'checkoutRate')!.text).toBe('-');
  });

  it('9. buildOpsTable: 날짜 + 지표 6열, 최근 날부터 14행 + 합계', () => {
    const s = sanitizeOpsSummary({ configured: true, days: [{ day: '2027-01-02', counts: { page_view: 4 } }] });
    const t = buildOpsTable(s, TODAY);
    expect(t.headers).toEqual(['날짜', '방문', '사용 시작', '내보내기', '저장', 'Pro 관심', '결제 창 열기']);
    expect(t.rows).toHaveLength(15);
    expect(t.rows[0]).toEqual(['01.02', '4', '0', '0', '0', '0', '0']);
    expect(t.rows[14][0]).toBe('합계');
    expect(t.rows[14][1]).toBe('4');
  });
});
