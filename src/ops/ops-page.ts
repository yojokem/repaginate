/**
 * 1212 · 1215 §4-5: /ops 운영자 관리 페이지 1차 화면 (휴대폰 우선 · 카드 보기 ↔ 표 보기).
 * - 운영자 키는 이 함수 안 변수에만 둔다(저장소 0). 잠그기를 누르면 지운다.
 * - 같은 출처 GET /ops/summary 1종만 부른다. 쓰기·결제·외부 발신 0.
 * - DOM은 createElement/textContent로만 만든다.
 */
import {
  buildOpsCards,
  buildOpsRates,
  buildOpsTable,
  sanitizeOpsSummary,
  OPS_WINDOW_DAYS,
  type OpsSummary,
} from './ops-metrics';
import { BETA_PRO_OPEN, ENABLE_PRO_UI } from '../ui/pro-modal';

export type OpsFetchResult =
  | { status: 'ok'; summary: OpsSummary }
  | { status: 'locked' }
  | { status: 'denied' }
  | { status: 'error' };

export const OPS_SUMMARY_PATH = '/ops/summary';

export const OPS_COPY = Object.freeze({
  title: '운영 현황',
  lockTitle: '운영자 전용',
  lockBody: '운영자 키를 넣으면 최근 14일 집계를 볼 수 있어요. 키는 이 화면을 닫으면 사라져요.',
  keyLabel: '운영자 키',
  open: '열기',
  checking: '확인하고 있어요',
  denied: '키가 맞지 않아요. 다시 넣어 주세요.',
  locked: '이 페이지는 잠겨 있어요. 운영자 콘솔에서 운영자 키를 설정하면 열 수 있어요.',
  error: '집계를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.',
  notConfigured: '집계가 아직 연결되지 않았어요. 운영자 콘솔에서 집계 조회 토큰을 설정하면 여기에 숫자가 나와요.',
  showTable: '표로 보기',
  showCards: '카드로 보기',
  refresh: '새로고침',
  lock: '잠그기',
  rangeNote: `최근 ${OPS_WINDOW_DAYS}일 · UTC 기준 · 개인 정보 없이 건수만`,
  todayLabel: '오늘',
  totalLabel: '14일 합계',
  historyLabel: '일자별 기록',
  tableCaption: `최근 ${OPS_WINDOW_DAYS}일 일자별 건수`,
  proOn: 'Pro 판매: 켜짐',
  proOff: 'Pro 판매: 꺼짐 · 지금은 전 기능 무료로 운영 중',
  proBeta: 'Pro 판매: 꺼짐 · 베타 기간이라 Pro 기능까지 모두 열려 있음',
  pending: '결제 완료 · 환불 요청 · 오류 신고는 다음 단계(운영자 장부)에서 추가돼요.',
});

export async function fetchOpsSummary(key: string): Promise<OpsFetchResult> {
  try {
    const res = await fetch(OPS_SUMMARY_PATH, {
      method: 'GET',
      headers: { Authorization: `Bearer ${key}` },
      cache: 'no-store',
      credentials: 'omit',
    });
    if (res.status === 404) return { status: 'locked' };
    if (res.status === 401) return { status: 'denied' };
    if (!res.ok) return { status: 'error' };
    return { status: 'ok', summary: sanitizeOpsSummary(await res.json()) };
  } catch {
    return { status: 'error' };
  }
}

export interface OpsPageDeps {
  fetchSummary?: (key: string) => Promise<OpsFetchResult>;
  now?: () => Date;
  /** 1217: Pro 판매 스위치 상태 표시(기본 = 단일 핀 ENABLE_PRO_UI). 시험에서만 바꾼다. */
  proEnabled?: boolean;
  /** 0183 (LOW-1224-2): 베타 개방 스위치 상태(기본 = 단일 핀 BETA_PRO_OPEN). 시험에서만 바꾼다. */
  betaOpen?: boolean;
}

/** 1217: 운영자가 Pro 판매 스위치 상태를 한눈에 보게 한다(읽기 전용 · 이 화면에서 바꾸지 않음). */
export function proStatusText(enabled: boolean, betaOpen = false): string {
  if (enabled) return OPS_COPY.proOn;
  return betaOpen ? OPS_COPY.proBeta : OPS_COPY.proOff; // 0183: 베타 개방 중이면 Pro가 열려 있음을 그대로 보인다
}

type ViewMode = 'cards' | 'table';

function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function hhmm(iso: string | null, fallback: Date): string {
  const d = iso ? new Date(iso) : fallback;
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function mountOpsPage(root: HTMLElement, deps: OpsPageDeps = {}): () => void {
  const doc = root.ownerDocument;
  const fetchSummary = deps.fetchSummary ?? fetchOpsSummary;
  const now = deps.now ?? (() => new Date());
  const proEnabled = deps.proEnabled ?? ENABLE_PRO_UI;
  const betaOpen = deps.betaOpen ?? BETA_PRO_OPEN; // 0183
  let key = '';
  let mode: ViewMode = 'cards';
  let last: OpsSummary | null = null;
  let disposed = false;

  const prevTitle = doc.title;
  doc.title = `${OPS_COPY.title} · Repaginate`;
  const robots = el(doc, 'meta');
  robots.setAttribute('name', 'robots');
  robots.setAttribute('content', 'noindex, nofollow');
  doc.head?.append(robots);

  const shell = el(doc, 'main', 'rp-ops');
  shell.setAttribute('aria-label', OPS_COPY.title);
  const status = el(doc, 'p', 'rp-ops-status');
  status.setAttribute('role', 'status');
  root.replaceChildren(shell);

  function renderLock(message = ''): void {
    const box = el(doc, 'section', 'rp-ops-lock');
    box.append(el(doc, 'h1', 'rp-ops-title', OPS_COPY.lockTitle), el(doc, 'p', 'rp-ops-muted', OPS_COPY.lockBody));
    const form = el(doc, 'form', 'rp-ops-form');
    const label = el(doc, 'label', 'rp-ops-label', OPS_COPY.keyLabel);
    const input = el(doc, 'input', 'rp-ops-input');
    input.type = 'password';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.id = 'rp-ops-key';
    label.htmlFor = input.id;
    const submit = el(doc, 'button', 'rp-ops-btn rp-ops-btn--primary', OPS_COPY.open);
    submit.type = 'submit';
    form.append(label, input, submit);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const value = input.value.trim();
      input.value = '';
      if (!value) return;
      key = value;
      void load();
    });
    status.textContent = message;
    box.append(form, status);
    shell.replaceChildren(box);
  }

  function toolbar(): HTMLElement {
    const bar = el(doc, 'div', 'rp-ops-toolbar');
    const toggle = el(doc, 'button', 'rp-ops-btn', mode === 'cards' ? OPS_COPY.showTable : OPS_COPY.showCards);
    toggle.type = 'button';
    toggle.setAttribute('aria-pressed', String(mode === 'table'));
    toggle.addEventListener('click', () => {
      mode = mode === 'cards' ? 'table' : 'cards';
      if (last) renderDashboard(last);
    });
    const refresh = el(doc, 'button', 'rp-ops-btn', OPS_COPY.refresh);
    refresh.type = 'button';
    refresh.addEventListener('click', () => void load());
    const lock = el(doc, 'button', 'rp-ops-btn', OPS_COPY.lock);
    lock.type = 'button';
    lock.addEventListener('click', () => {
      key = '';
      last = null;
      renderLock();
    });
    bar.append(toggle, refresh, lock);
    return bar;
  }

  function renderCards(summary: OpsSummary): HTMLElement {
    const cards = buildOpsCards(summary, now());
    const wrap = el(doc, 'div', 'rp-ops-body');
    const rates = el(doc, 'dl', 'rp-ops-rates');
    for (const r of buildOpsRates(cards)) {
      const item = el(doc, 'div', 'rp-ops-rate');
      item.append(el(doc, 'dt', undefined, r.label), el(doc, 'dd', undefined, r.text));
      rates.append(item);
    }
    const list = el(doc, 'ul', 'rp-ops-cards');
    for (const c of cards) {
      const li = el(doc, 'li', 'rp-ops-card');
      li.dataset.metric = c.id;
      const details = el(doc, 'details');
      const sum = el(doc, 'summary', 'rp-ops-card-head');
      const name = el(doc, 'span', 'rp-ops-card-name', c.label);
      const total = el(doc, 'strong', 'rp-ops-card-total', String(c.total));
      total.setAttribute('aria-label', `${OPS_COPY.totalLabel} ${c.total}`);
      const sub = el(doc, 'span', 'rp-ops-card-sub', `${OPS_COPY.todayLabel} ${c.today} · ${c.deltaText}`);
      const spark = el(doc, 'span', 'rp-ops-spark');
      spark.setAttribute('aria-hidden', 'true');
      const max = Math.max(1, ...c.spark);
      for (const v of c.spark) {
        const bar = el(doc, 'span', 'rp-ops-spark-bar');
        bar.style.height = `${Math.max(4, Math.round((v / max) * 100))}%`;
        spark.append(bar);
      }
      sum.append(name, total, sub, spark);
      const hist = el(doc, 'ol', 'rp-ops-history');
      hist.setAttribute('aria-label', `${c.label} ${OPS_COPY.historyLabel}`);
      for (const h of c.history) {
        const row = el(doc, 'li');
        row.append(el(doc, 'span', undefined, h.day.slice(5).replace('-', '.')), el(doc, 'span', undefined, String(h.value)));
        hist.append(row);
      }
      details.append(sum, el(doc, 'p', 'rp-ops-muted', c.hint), hist);
      li.append(details);
      list.append(li);
    }
    wrap.append(rates, list);
    return wrap;
  }

  function renderTable(summary: OpsSummary): HTMLElement {
    const t = buildOpsTable(summary, now());
    const wrap = el(doc, 'div', 'rp-ops-tablewrap');
    const table = el(doc, 'table', 'rp-ops-table');
    table.append(el(doc, 'caption', undefined, OPS_COPY.tableCaption));
    const thead = el(doc, 'thead');
    const hr = el(doc, 'tr');
    for (const h of t.headers) {
      const th = el(doc, 'th', undefined, h);
      th.scope = 'col';
      hr.append(th);
    }
    thead.append(hr);
    const tbody = el(doc, 'tbody');
    for (const row of t.rows) {
      const tr = el(doc, 'tr');
      row.forEach((cell, i) => {
        if (i === 0) {
          const th = el(doc, 'th', undefined, cell);
          th.scope = 'row';
          tr.append(th);
        } else tr.append(el(doc, 'td', undefined, cell));
      });
      tbody.append(tr);
    }
    table.append(thead, tbody);
    wrap.append(table);
    return wrap;
  }

  function renderDashboard(summary: OpsSummary): void {
    const head = el(doc, 'header', 'rp-ops-head');
    head.append(
      el(doc, 'h1', 'rp-ops-title', OPS_COPY.title),
      el(doc, 'p', 'rp-ops-muted', `${OPS_COPY.rangeNote} · 갱신 ${hhmm(summary.generatedAt, now())}`),
      el(doc, 'p', 'rp-ops-pro', proStatusText(proEnabled, betaOpen)),
      toolbar(),
    );
    const parts: HTMLElement[] = [head];
    if (!summary.configured) {
      parts.push(el(doc, 'p', 'rp-ops-notice', OPS_COPY.notConfigured));
    }
    parts.push(mode === 'cards' ? renderCards(summary) : renderTable(summary));
    parts.push(el(doc, 'p', 'rp-ops-muted', OPS_COPY.pending));
    status.textContent = '';
    parts.push(status);
    shell.replaceChildren(...parts);
  }

  async function load(): Promise<void> {
    if (!key) return renderLock();
    status.textContent = OPS_COPY.checking;
    const result = await fetchSummary(key);
    if (disposed) return;
    if (result.status === 'ok') {
      last = result.summary;
      renderDashboard(result.summary);
      return;
    }
    if (result.status === 'error' && last) {
      status.textContent = OPS_COPY.error;
      return;
    }
    key = '';
    last = null;
    renderLock(result.status === 'denied' ? OPS_COPY.denied : result.status === 'locked' ? OPS_COPY.locked : OPS_COPY.error);
  }

  renderLock();

  return () => {
    disposed = true;
    key = '';
    last = null;
    robots.remove();
    doc.title = prevTitle;
    shell.remove();
  };
}
