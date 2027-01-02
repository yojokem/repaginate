/**
 * 1212 · 1215 §4: /ops 운영자 관리 페이지 1차 — 순수 집계·검증 모듈.
 * Zero-PII: /e 익명 집계(이벤트 이름 × 일자 건수)만 다룬다. 사람·기기·주소를 가리키는 값은 받지도 보여 주지도 않는다.
 * 화면(ops-page.ts)과 서버 함수(functions/ops/summary.ts)가 같은 화이트리스트를 쓴다.
 */

/** functions/e.ts ALLOWED_EVENTS와 같은 8종. 이 밖의 키는 버린다. */
export const OPS_EVENTS = [
  'page_view',
  'sample_load',
  'paste_input',
  'preset_change',
  'pdf_export_done',
  'rpage_save',
  'pro_cta_click',
  'checkout_open',
] as const;
export type OpsEvent = (typeof OPS_EVENTS)[number];
const OPS_EVENT_SET = new Set<string>(OPS_EVENTS);

/** 최근 며칠을 보여 줄지(서버 조회 범위와 같다). */
export const OPS_WINDOW_DAYS = 14;
/** 카드의 막대 칸 수 */
export const OPS_SPARK_DAYS = 7;
/** 한 칸 값 상한(비정상 응답 방어). */
const MAX_COUNT = 1_000_000_000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export type OpsCounts = Partial<Record<OpsEvent, number>>;
export interface OpsDay {
  day: string;
  counts: OpsCounts;
}
export interface OpsSummary {
  /** 서버에 집계 조회 비밀값이 설정되어 있는지 */
  configured: boolean;
  /** 서버가 응답을 만든 시각(ISO). 없으면 null */
  generatedAt: string | null;
  days: OpsDay[];
}

export type OpsMetricId = 'visits' | 'starts' | 'exports' | 'saves' | 'proInterest' | 'checkouts';
export interface OpsMetricDef {
  id: OpsMetricId;
  label: string;
  hint: string;
  events: readonly OpsEvent[];
}

/** 1215 §4-4 지표 정의. 가입 기능이 없는 제품이라 "가입" 대신 "사용 시작"을 둔다. */
export const OPS_METRICS: readonly OpsMetricDef[] = Object.freeze([
  { id: 'visits', label: '방문', hint: '랜딩·편집기 첫 화면', events: ['page_view'] },
  { id: 'starts', label: '사용 시작', hint: '붙여넣기 또는 샘플 열기', events: ['paste_input', 'sample_load'] },
  { id: 'exports', label: '내보내기', hint: 'PDF 저장 완료', events: ['pdf_export_done'] },
  { id: 'saves', label: '저장', hint: '.rpage 저장', events: ['rpage_save'] },
  { id: 'proInterest', label: 'Pro 관심', hint: 'Pro 버튼 누름', events: ['pro_cta_click'] },
  { id: 'checkouts', label: '결제 창 열기', hint: '결제 완료 아님', events: ['checkout_open'] },
] as const);

export interface OpsRateDef {
  id: 'startRate' | 'exportRate' | 'checkoutRate';
  label: string;
  num: OpsMetricId;
  den: OpsMetricId;
}
export const OPS_RATES: readonly OpsRateDef[] = Object.freeze([
  { id: 'startRate', label: '사용 시작 / 방문', num: 'starts', den: 'visits' },
  { id: 'exportRate', label: '내보내기 / 사용 시작', num: 'exports', den: 'starts' },
  { id: 'checkoutRate', label: '결제 창 / Pro 관심', num: 'checkouts', den: 'proInterest' },
] as const);

function toCount(v: unknown): number | null {
  const n = typeof v === 'string' && /^\d+(\.\d+)?$/.test(v) ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) return null;
  return Math.min(MAX_COUNT, Math.round(n));
}

function isValidDay(v: unknown): v is string {
  if (typeof v !== 'string' || !DAY_RE.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;
}

/** 허용 키·값만 남긴다. 모르는 키·음수·비정수·잘못된 날짜는 버린다(Zero-PII 재확인). */
export function sanitizeOpsSummary(raw: unknown): OpsSummary {
  const out: OpsSummary = { configured: false, generatedAt: null, days: [] };
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  out.configured = r.configured === true;
  if (typeof r.generatedAt === 'string' && Number.isFinite(Date.parse(r.generatedAt)) && r.generatedAt.length <= 40) {
    out.generatedAt = new Date(Date.parse(r.generatedAt)).toISOString();
  }
  if (!Array.isArray(r.days)) return out;
  const byDay = new Map<string, OpsCounts>();
  for (const d of r.days.slice(0, 64)) {
    if (!d || typeof d !== 'object') continue;
    const day = (d as Record<string, unknown>).day;
    const counts = (d as Record<string, unknown>).counts;
    if (!isValidDay(day) || !counts || typeof counts !== 'object') continue;
    const clean: OpsCounts = byDay.get(day) ?? {};
    for (const [k, v] of Object.entries(counts as Record<string, unknown>)) {
      if (!OPS_EVENT_SET.has(k)) continue;
      const n = toCount(v);
      if (n === null) continue;
      clean[k as OpsEvent] = Math.min(MAX_COUNT, (clean[k as OpsEvent] ?? 0) + n);
    }
    byDay.set(day, clean);
  }
  out.days = [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([day, counts]) => ({ day, counts }));
  return out;
}

/** Analytics Engine SQL 응답 행({ev, day, c})을 일자별 건수로 묶는다. */
export function aeRowsToDays(rows: unknown): OpsDay[] {
  if (!Array.isArray(rows)) return [];
  const byDay = new Map<string, OpsCounts>();
  for (const row of rows.slice(0, 2000)) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const ev = typeof r.ev === 'string' ? r.ev : '';
    const day = typeof r.day === 'string' ? r.day.slice(0, 10) : '';
    const c = toCount(r.c);
    if (!OPS_EVENT_SET.has(ev) || !isValidDay(day) || c === null) continue;
    const counts = byDay.get(day) ?? {};
    counts[ev as OpsEvent] = Math.min(MAX_COUNT, (counts[ev as OpsEvent] ?? 0) + c);
    byDay.set(day, counts);
  }
  return sanitizeOpsSummary({ configured: true, days: [...byDay.entries()].map(([day, counts]) => ({ day, counts })) }).days;
}

const DATASET_RE = /^[A-Za-z0-9_]{1,64}$/;

/** 최근 N일 `이벤트 × 일자` 건수만 묻는 SQL. 데이터셋 이름은 영문·숫자·밑줄만 허용(주입 방지). */
export function buildAeSummaryQuery(dataset: string, days = OPS_WINDOW_DAYS): string | null {
  if (!DATASET_RE.test(dataset)) return null;
  const n = Math.max(1, Math.min(90, Math.floor(days)));
  return (
    `SELECT blob1 AS ev, toStartOfInterval(timestamp, INTERVAL '1' DAY) AS day, SUM(_sample_interval) AS c ` +
    `FROM ${dataset} WHERE timestamp > NOW() - INTERVAL '${n}' DAY GROUP BY ev, day FORMAT JSON`
  );
}

/** 길이가 달라도 일찍 끝나지 않는 비교(운영자 키 확인용). */
export function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  const len = Math.max(x.length, y.length);
  let diff = x.length ^ y.length;
  for (let i = 0; i < len; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export function utcDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** today(UTC)부터 거꾸로 n일, 오래된 날부터 */
export function windowDays(today: Date, n = OPS_WINDOW_DAYS): string[] {
  const base = Date.parse(`${utcDay(today)}T00:00:00Z`);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(utcDay(new Date(base - i * 86_400_000)));
  return out;
}

function metricValue(counts: OpsCounts | undefined, def: OpsMetricDef): number {
  if (!counts) return 0;
  return def.events.reduce((s, ev) => s + (counts[ev] ?? 0), 0);
}

export interface OpsCardModel {
  id: OpsMetricId;
  label: string;
  hint: string;
  total: number;
  today: number;
  yesterday: number;
  /** 어제 대비 증감 문구 */
  deltaText: string;
  /** 최근 7일(오래된 날부터) */
  spark: number[];
  /** 최근 14일(최근 날부터) — 카드 펼침 진행 기록 */
  history: { day: string; value: number }[];
}

export function buildOpsCards(summary: OpsSummary, today: Date): OpsCardModel[] {
  const days = windowDays(today);
  const map = new Map(summary.days.map((d) => [d.day, d.counts]));
  return OPS_METRICS.map((def) => {
    const series = days.map((day) => ({ day, value: metricValue(map.get(day), def) }));
    const t = series[series.length - 1]?.value ?? 0;
    const y = series[series.length - 2]?.value ?? 0;
    const diff = t - y;
    return {
      id: def.id,
      label: def.label,
      hint: def.hint,
      total: series.reduce((s, p) => s + p.value, 0),
      today: t,
      yesterday: y,
      deltaText: diff === 0 ? '어제와 같음' : diff > 0 ? `어제보다 ${diff} 많음` : `어제보다 ${-diff} 적음`,
      spark: series.slice(-OPS_SPARK_DAYS).map((p) => p.value),
      history: [...series].reverse(),
    };
  });
}

export function formatRate(num: number, den: number): string {
  if (den <= 0) return '-';
  return `${(Math.round((num / den) * 1000) / 10).toFixed(1)}%`;
}

export function buildOpsRates(cards: readonly OpsCardModel[]): { id: OpsRateDef['id']; label: string; text: string }[] {
  const total = new Map(cards.map((c) => [c.id, c.total]));
  return OPS_RATES.map((r) => ({ id: r.id, label: r.label, text: formatRate(total.get(r.num) ?? 0, total.get(r.den) ?? 0) }));
}

/** 표 보기: 행 = 일자(최근 날부터), 열 = 지표 */
export function buildOpsTable(summary: OpsSummary, today: Date): { headers: string[]; rows: string[][] } {
  const cards = buildOpsCards(summary, today);
  const days = windowDays(today).reverse();
  const headers = ['날짜', ...cards.map((c) => c.label)];
  const rows = days.map((day, i) => [day.slice(5).replace('-', '.'), ...cards.map((c) => String(c.history[i]?.value ?? 0))]);
  rows.push(['합계', ...cards.map((c) => String(c.total))]);
  return { headers, rows };
}
