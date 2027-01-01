// 0093: 인라인 Accept/Reject 컨트롤러 (DOM 없음 · 무료 100% · 게이트 없음). app.ts 배선은 후속 패치.
import {
  acceptItem,
  addReviewItem,
  cursorPoints,
  rejectItem,
  resolveAll,
  type CursorPoint,
  type ReviewItem,
} from '../lib/review-changes';

export const REVIEW_MESSAGES = {
  ACCEPTED: '변경을 반영했어요.',
  REJECTED: '변경을 되돌렸어요.',
  ALL_ACCEPTED: '모든 변경을 반영했어요.',
  ALL_REJECTED: '모든 변경을 되돌렸어요.',
  STALE: '문서가 바뀌어 이 변경을 처리할 수 없어요.',
  INVALID: '이 변경은 검토 목록에 올릴 수 없어요.',
  EMPTY: '검토할 변경이 없어요.',
} as const;

export interface ReviewDeps {
  getText(): string;
  setText(text: string): void;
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
      const before = deps.getText();
      const r = resolveAll(before, items, 'reject');
      if (r.text !== before) deps.setText(r.text);
      items = r.items;
      // 0131: 어긋난 항목이 남으면 '모두 되돌렸어요'라고 하지 않는다 (기존 STALE 문구 재사용).
      return items.length > 0 ? REVIEW_MESSAGES.STALE : REVIEW_MESSAGES.ALL_REJECTED;
    },
    pending: () => items.slice(),
    cursors: () => cursorPoints(items),
    status: () => (items.length === 0 ? REVIEW_MESSAGES.EMPTY : `검토할 변경 ${items.length}건`),
  };
}
