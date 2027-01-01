import { describe, expect, it } from 'vitest';
import { createReviewController, REVIEW_MESSAGES } from '../../src/ui/review-panel';
import type { ReviewItem } from '../../src/lib/review-changes';

function item(id: string, start: number, inserted: string, removed: string): ReviewItem {
  return {
    id,
    range: { start, end: start + inserted.length },
    inserted,
    removed,
    at: 1,
    actor: { actorId: 'h1', actorType: 'human' },
  } as unknown as ReviewItem;
}

describe('0131 review rejectAll stale leftovers', () => {
  it('reports STALE (not ALL_REJECTED) when a stale item stays pending', () => {
    let text = 'abc XYZ def';
    let sets = 0;
    const ctl = createReviewController({ getText: () => text, setText: (t) => { text = t; sets++; } });
    expect(ctl.add(item('a', 0, 'abc', 'A'))).toBeNull();
    expect(ctl.add(item('b', 4, 'XYZ', 'x'))).toBeNull();
    text = 'abc QQQ def';
    expect(ctl.rejectAll()).toBe(REVIEW_MESSAGES.STALE);
    expect(text).toBe('A QQQ def');
    expect(sets).toBe(1);
    expect(ctl.pending().map((x) => x.id)).toEqual(['b']);
  });

  it('skips setText and reports STALE when nothing changes text', () => {
    let text = 'abc';
    let sets = 0;
    const ctl = createReviewController({ getText: () => text, setText: (t) => { text = t; sets++; } });
    expect(ctl.add(item('a', 0, 'abc', 'A'))).toBeNull();
    text = 'zzz';
    expect(ctl.rejectAll()).toBe(REVIEW_MESSAGES.STALE);
    expect(sets).toBe(0);
  });

  it('keeps ALL_REJECTED when every item is rejected', () => {
    let text = 'zzz';
    let sets = 0;
    const ctl2 = createReviewController({ getText: () => text, setText: (t) => { text = t; sets++; } });
    expect(ctl2.add(item('c', 0, 'zzz', 'y'))).toBeNull();
    expect(ctl2.rejectAll()).toBe(REVIEW_MESSAGES.ALL_REJECTED);
    expect(text).toBe('y');
    expect(ctl2.pending()).toEqual([]);
  });
});
