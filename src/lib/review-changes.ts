// 0093: 편집 주체별 커서 포인트 + 인라인 Accept/Reject 코어 (무료 100% · 로컬 전용 · 네트워크 0).
// 순수 함수만 둔다. 타입 정본은 change-tracking.ts(타입 전용)이며 여기서는 import type만 쓴다.
// 앱 배선(textarea 오버레이·버튼)은 후속 패치. .rpage 스키마 무변경.
import type { ActorRef, ChangeRecord, TextRange } from './change-tracking';

/** 검토 항목: 변경 기록 + 되돌리기에 필요한 원문(removed)과 들어간 글(inserted). range는 현재 텍스트 기준. */
export interface ReviewItem extends ChangeRecord {
  removed: string;
  inserted: string;
}

export interface CursorPoint {
  actor: ActorRef;
  caret: number;
  pending: number;
}

export interface ReviewResult {
  text: string;
  items: ReviewItem[];
}

function overlaps(a: TextRange, b: TextRange): boolean {
  return a.start < b.end && b.start < a.end;
}

function validRange(r: TextRange, len: number): boolean {
  return Number.isInteger(r.start) && Number.isInteger(r.end) && r.start >= 0 && r.start <= r.end && r.end <= len;
}

/** 현재 텍스트에서 [start,end)를 dead 길이에서 live 길이로 바꾼 뒤 다른 항목의 range를 옮긴다. */
export function shiftItems(items: ReviewItem[], at: number, deadLen: number, liveLen: number): ReviewItem[] {
  const delta = liveLen - deadLen;
  const end = at + deadLen;
  return items.map((it) => {
    if (it.range.start >= end) {
      return { ...it, range: { start: it.range.start + delta, end: it.range.end + delta } };
    }
    return it;
  });
}

/** 새 변경을 대기(pending) 항목으로 올린다. 범위가 틀렸거나 기존 대기 항목과 겹치면 null. */
export function addReviewItem(text: string, items: ReviewItem[], item: ReviewItem): ReviewItem[] | null {
  if (!validRange(item.range, text.length)) return null;
  if (text.slice(item.range.start, item.range.end) !== item.inserted) return null;
  if (items.some((x) => x.id === item.id)) return null;
  if (items.some((x) => (x.status ?? 'pending') === 'pending' && overlaps(x.range, item.range))) return null;
  const next = [...items, { ...item, status: 'pending' as const }];
  next.sort((a, b) => a.range.start - b.range.start || a.at - b.at);
  return next;
}

/** 수락: 텍스트는 그대로, 항목만 목록에서 뺀다. */
export function acceptItem(text: string, items: ReviewItem[], id: string): ReviewResult | null {
  if (!items.some((x) => x.id === id)) return null;
  return { text, items: items.filter((x) => x.id !== id) };
}

/** 거절: inserted 구간을 removed 원문으로 되돌리고 뒤쪽 항목 range를 옮긴다. 텍스트가 어긋나 있으면 null. */
export function rejectItem(text: string, items: ReviewItem[], id: string): ReviewResult | null {
  const it = items.find((x) => x.id === id);
  if (!it || !validRange(it.range, text.length)) return null;
  if (text.slice(it.range.start, it.range.end) !== it.inserted) return null;
  const nextText = text.slice(0, it.range.start) + it.removed + text.slice(it.range.end);
  const rest = items.filter((x) => x.id !== id);
  return { text: nextText, items: shiftItems(rest, it.range.start, it.inserted.length, it.removed.length) };
}

/** 모두 수락 또는 모두 거절. 거절은 뒤에서부터 적용해 앞 항목 range가 흔들리지 않게 한다. */
export function resolveAll(text: string, items: ReviewItem[], mode: 'accept' | 'reject'): ReviewResult {
  if (mode === 'accept') return { text, items: [] };
  let cur: ReviewResult = { text, items };
  const order = [...items].sort((a, b) => b.range.start - a.range.start);
  for (const it of order) {
    const r = rejectItem(cur.text, cur.items, it.id);
    if (r) cur = r;
  }
  return cur;
}

/** 주체별 커서 포인트: 대기 항목 중 가장 최근 변경의 끝 위치. 사람 먼저, 같은 종류는 label 순. */
export function cursorPoints(items: ReviewItem[]): CursorPoint[] {
  const byActor = new Map<string, { item: ReviewItem; count: number }>();
  for (const it of items) {
    if ((it.status ?? 'pending') !== 'pending') continue;
    const cur = byActor.get(it.actor.actorId);
    if (!cur) byActor.set(it.actor.actorId, { item: it, count: 1 });
    else byActor.set(it.actor.actorId, { item: it.at >= cur.item.at ? it : cur.item, count: cur.count + 1 });
  }
  return [...byActor.values()]
    .map(({ item, count }) => ({ actor: item.actor, caret: item.range.end, pending: count }))
    .sort(
      (a, b) =>
        (a.actor.actorType === b.actor.actorType ? 0 : a.actor.actorType === 'human' ? -1 : 1) ||
        (a.actor.label ?? '').localeCompare(b.actor.label ?? '') ||
        a.caret - b.caret,
    );
}
