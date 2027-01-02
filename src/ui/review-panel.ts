// 0093: 인라인 Accept/Reject 컨트롤러 (무료 100% · 게이트 없음). 0137: 패널 DOM + app.ts 배선(붙여넣기 검토).
import {
  acceptItem,
  addReviewItem,
  cursorPoints,
  rejectItem,
  resolveAll,
  shiftItems,
  type CursorPoint,
  type ReviewItem,
} from '../lib/review-changes';
import { createDisclosure } from './disclosure';

export const REVIEW_MESSAGES = {
  ACCEPTED: '변경을 반영했어요.',
  REJECTED: '변경을 되돌렸어요.',
  ALL_ACCEPTED: '모든 변경을 반영했어요.',
  ALL_REJECTED: '모든 변경을 되돌렸어요.',
  STALE: '문서가 바뀌어 이 변경을 처리할 수 없어요.',
  INVALID: '이 변경은 검토 목록에 올릴 수 없어요.',
  EMPTY: '검토할 변경이 없어요.',
  LOCKED: '잠긴 구역이 있어 이 변경을 되돌릴 수 없어요.',
} as const;

export interface ReviewDeps {
  getText(): string;
  setText(text: string): void;
  /** 0137: 되돌리기 전에 새 본문을 써도 되는지(잠긴 구역 등). 없으면 늘 허용. */
  canSetText?(next: string): boolean;
}

export interface ReviewController {
  add(item: ReviewItem): string | null;
  accept(id: string): string;
  reject(id: string): string;
  acceptAll(): string;
  rejectAll(): string;
  pending(): ReviewItem[];
  cursors(): CursorPoint[];
  status(): string;
  /** 0137: 사용자 편집(이전 본문 기준 edit 구간 → insertedLength 글자) 뒤 뒤쪽 항목 위치를 옮긴다. */
  applyEdit(edit: { start: number; end: number }, insertedLength: number): void;
  /** 0137: 본문 통째 교체(파일 열기·샘플·기록 복원) 뒤 목록을 비운다. */
  clear(): void;
}

export function createReviewController(deps: ReviewDeps): ReviewController {
  let items: ReviewItem[] = [];
  return {
    add(item) {
      const next = addReviewItem(deps.getText(), items, item);
      if (!next) return REVIEW_MESSAGES.INVALID;
      items = next;
      return null;
    },
    accept(id) {
      const r = acceptItem(deps.getText(), items, id);
      if (!r) return REVIEW_MESSAGES.STALE;
      items = r.items;
      return REVIEW_MESSAGES.ACCEPTED;
    },
    reject(id) {
      const r = rejectItem(deps.getText(), items, id);
      if (!r) return REVIEW_MESSAGES.STALE;
      if (deps.canSetText && !deps.canSetText(r.text)) return REVIEW_MESSAGES.LOCKED;
      deps.setText(r.text);
      items = r.items;
      return REVIEW_MESSAGES.REJECTED;
    },
    acceptAll() {
      if (items.length === 0) return REVIEW_MESSAGES.EMPTY;
      items = resolveAll(deps.getText(), items, 'accept').items;
      return REVIEW_MESSAGES.ALL_ACCEPTED;
    },
    rejectAll() {
      if (items.length === 0) return REVIEW_MESSAGES.EMPTY;
      // 0157 (LOW-1035-1): 한 덩어리 대신 항목마다 뒤에서부터 되돌린다. 잠긴 구역과 실제로 겹친 항목만 남기고(LOCKED),
      // 본문도 항목마다 따로 써서 사이에 낀 안 잠긴 구역의 위치가 그대로 맞는다.
      let locked = false;
      const order = [...items].sort((a, b) => b.range.start - a.range.start);
      for (const it of order) {
        const cur = deps.getText();
        const r = rejectItem(cur, items, it.id);
        if (!r) continue;
        if (deps.canSetText && !deps.canSetText(r.text)) {
          locked = true;
          continue;
        }
        if (r.text !== cur) deps.setText(r.text);
        items = r.items;
      }
      if (locked) return REVIEW_MESSAGES.LOCKED;
      // 0131: 어긋난 항목이 남으면 '모두 되돌렸어요'라고 하지 않는다 (기존 STALE 문구 재사용).
      return items.length > 0 ? REVIEW_MESSAGES.STALE : REVIEW_MESSAGES.ALL_REJECTED;
    },
    pending: () => items.slice(),
    cursors: () => cursorPoints(items),
    status: () => (items.length === 0 ? REVIEW_MESSAGES.EMPTY : `검토할 변경 ${items.length}건`),
    applyEdit(edit, insertedLength) {
      // 편집 구간 뒤 항목만 옮긴다. 구간과 겹친 항목은 그대로 두며, 되돌릴 때 글자가 달라 STALE로 안내된다.
      items = shiftItems(items, edit.start, edit.end - edit.start, insertedLength);
    },
    clear() {
      items = [];
    },
  };
}

/** 0137: 검토 행 한 줄 글자. 붙여넣은 글 앞 24자(줄바꿈은 공백). 빈 삽입은 삭제로 적는다. */
export function reviewRowText(item: ReviewItem): string {
  const who = item.actor.label ?? (item.source === 'paste' ? '붙여넣기' : '변경');
  const flat = item.inserted.replace(/\s+/g, ' ').trim();
  const body = flat.length === 0 ? '(지운 글)' : flat.length > 24 ? `${flat.slice(0, 24)}…` : flat;
  return `${who} · "${body}"`;
}

/**
 * 0137: 변경 검토 패널 DOM (무료 100% · 게이트 없음 · 네트워크 0 · .rpage 저장 0). 글자는 textContent만 쓴다.
 * '붙여넣기 검토' 체크가 켜져 있을 때 app.ts가 붙여넣기를 항목으로 올린다. 행마다 반영/되돌리기, 전체 반영/되돌리기.
 */
export function createReviewPanel(ctl: ReviewController, opts: { onStatus(msg: string): void; onChange?(): void }) {
  const { el, summary } = createDisclosure(document);
  el.className = 'rp-history rp-review';
  summary.textContent = '변경 검토';
  const trackLabel = document.createElement('label');
  const track = document.createElement('input');
  track.type = 'checkbox';
  const trackText = document.createElement('span');
  trackText.textContent = ' 붙여넣기를 검토 목록에 올리기';
  trackLabel.append(track, trackText);
  const allAccept = document.createElement('button');
  allAccept.type = 'button';
  allAccept.textContent = '모두 반영';
  const allReject = document.createElement('button');
  allReject.type = 'button';
  allReject.textContent = '모두 되돌리기';
  const statusLine = document.createElement('p');
  statusLine.className = 'rp-history-status';
  statusLine.setAttribute('aria-live', 'polite');
  const list = document.createElement('ul');
  list.className = 'rp-history-list';
  el.append(summary, trackLabel, allAccept, allReject, statusLine, list);

  const say = (msg: string) => {
    statusLine.textContent = msg;
    opts.onStatus(msg);
    refresh();
    opts.onChange?.();
  };
  allAccept.addEventListener('click', () => say(ctl.acceptAll()));
  allReject.addEventListener('click', () => say(ctl.rejectAll()));

  function refresh(): void {
    const rows = ctl.pending();
    list.replaceChildren(
      ...rows.map((it) => {
        const li = document.createElement('li');
        const line = reviewRowText(it);
        const text = document.createElement('span');
        text.textContent = line;
        const ok = document.createElement('button');
        ok.type = 'button';
        ok.textContent = '반영';
        ok.setAttribute('aria-label', `${line} 반영`);
        ok.addEventListener('click', () => say(ctl.accept(it.id)));
        const no = document.createElement('button');
        no.type = 'button';
        no.textContent = '되돌리기';
        no.setAttribute('aria-label', `${line} 되돌리기`);
        no.addEventListener('click', () => say(ctl.reject(it.id)));
        li.append(text, ok, no);
        return li;
      }),
    );
    list.hidden = rows.length === 0;
    allAccept.disabled = rows.length === 0;
    allReject.disabled = rows.length === 0;
    summary.textContent = rows.length > 0 ? `변경 검토 · ${rows.length}건` : '변경 검토';
    if (rows.length === 0 && !statusLine.textContent) statusLine.textContent = REVIEW_MESSAGES.EMPTY;
    // 0157 (OBS-1045-1): 행이 생기면 남아 있던 '검토할 변경이 없어요.'를 지운다.
    else if (rows.length > 0 && statusLine.textContent === REVIEW_MESSAGES.EMPTY) statusLine.textContent = '';
  }
  refresh();
  return { el, refresh, tracking: () => track.checked };
}
