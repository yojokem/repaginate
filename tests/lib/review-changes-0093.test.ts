import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { ActorRef } from '../../src/lib/change-tracking';
import { addReviewItem, cursorPoints, rejectItem, resolveAll, type ReviewItem } from '../../src/lib/review-changes';
import { createReviewController, REVIEW_MESSAGES } from '../../src/ui/review-panel';
import { expectProSwitchIntact } from '../helpers/pro-switch';

const ai: ActorRef = { actorId: 'a1', actorType: 'ai' as const, color: '#7A2E2E', label: 'AI' };
const me: ActorRef = { actorId: 'h1', actorType: 'human' as const, color: '#1A1916', label: '나' };

function item(id: string, start: number, inserted: string, removed: string, actor = ai, at = 1): ReviewItem {
  return { id, actor, range: { start, end: start + inserted.length }, kind: 'replace', source: 'ai', at, inserted, removed };
}

describe('0093 review changes core', () => {
  const text = 'Hello BIG world NEW end';
  it('add: valid item goes pending, sorted by start', () => {
    const a = addReviewItem(text, [], item('b', 16, 'NEW', 'old'))!;
    const b = addReviewItem(text, a, item('a', 6, 'BIG', 'small'))!;
    expect(b.map((x) => x.id)).toEqual(['a', 'b']);
    expect(b.every((x) => x.status === 'pending')).toBe(true);
  });
  it('add: rejects bad range, mismatch, overlap, dup id', () => {
    const a = addReviewItem(text, [], item('a', 6, 'BIG', 'small'))!;
    expect(addReviewItem(text, [], item('x', 100, 'Z', ''))).toBeNull();
    expect(addReviewItem(text, [], item('x', 6, 'BAG', ''))).toBeNull();
    expect(addReviewItem(text, a, item('x', 7, 'IG', ''))).toBeNull();
    expect(addReviewItem(text, a, item('a', 16, 'NEW', ''))).toBeNull();
  });
  it('reject restores original and shifts later ranges', () => {
    const list = addReviewItem(text, addReviewItem(text, [], item('a', 6, 'BIG', 'small'))!, item('b', 16, 'NEW', 'old'))!;
    const r = rejectItem(text, list, 'a')!;
    expect(r.text).toBe('Hello small world NEW end');
    expect(r.text.slice(r.items[0].range.start, r.items[0].range.end)).toBe('NEW');
  });
  it('reject on stale text returns null', () => {
    const list = addReviewItem(text, [], item('a', 6, 'BIG', 'small'))!;
    expect(rejectItem('Hello xyz world', list, 'a')).toBeNull();
  });
  it('rejectAll restores both regardless of order', () => {
    const list = addReviewItem(text, addReviewItem(text, [], item('a', 6, 'BIG', 'small'))!, item('b', 16, 'NEW', 'old'))!;
    const r = resolveAll(text, list, 'reject');
    expect(r.text).toBe('Hello small world old end');
    expect(r.items).toEqual([]);
    expect(resolveAll(text, list, 'accept')).toEqual({ text, items: [] });
  });
  it('cursor points: one per actor, latest change end, human first', () => {
    let list = addReviewItem(text, [], item('a', 6, 'BIG', 'small', ai, 1))!;
    list = addReviewItem(text, list, item('b', 16, 'NEW', 'old', ai, 5))!;
    list = addReviewItem(text, list, item('c', 0, 'Hello', 'Hi', me, 2))!;
    const pts = cursorPoints(list);
    expect(pts.map((p) => [p.actor.actorId, p.caret, p.pending])).toEqual([
      ['h1', 5, 1],
      ['a1', 19, 2],
    ]);
  });
});

describe('0093 review controller', () => {
  it('accept keeps text, reject rewrites text, messages', () => {
    let t = 'Hello BIG world';
    const ctl = createReviewController({ getText: () => t, setText: (v) => (t = v) });
    expect(ctl.add(item('a', 6, 'BIG', 'small'))).toBeNull();
    expect(ctl.add(item('z', 0, 'nope', ''))).toBe(REVIEW_MESSAGES.INVALID);
    expect(ctl.status()).toBe('검토할 변경 1건');
    expect(ctl.reject('a')).toBe(REVIEW_MESSAGES.REJECTED);
    expect(t).toBe('Hello small world');
    expect(ctl.reject('a')).toBe(REVIEW_MESSAGES.STALE);
    expect(ctl.acceptAll()).toBe(REVIEW_MESSAGES.EMPTY);
    expect(ctl.add(item('b', 0, 'Hello', 'Hi'))).toBeNull();
    expect(ctl.accept('b')).toBe(REVIEW_MESSAGES.ACCEPTED);
    expect(t).toBe('Hello small world');
  });
  it('boundary: no gate, no network, wired only through review-panel (0137), change-tracking stays type-only', () => {
    for (const f of ['src/lib/review-changes.ts', 'src/ui/review-panel.ts']) {
      const s = readFileSync(f, 'utf8');
      expect(s).not.toMatch(/isPro|resolveFeatureGate|fetch\(|localStorage|indexedDB|innerHTML|contentEditable|readOnly/);
    }
    expect(readFileSync('src/lib/review-changes.ts', 'utf8')).toMatch(/import type \{[^}]+\} from '\.\/change-tracking'/);
    // 0137: app.ts는 review-panel만 거쳐 배선하고 review-changes를 직접 import하지 않는다.
    expect(readFileSync('src/ui/app.ts', 'utf8')).toMatch(/from '\.\/review-panel'/);
    expect(readFileSync('src/ui/app.ts', 'utf8')).not.toMatch(/review-changes/);
    expectProSwitchIntact();
  });
});
