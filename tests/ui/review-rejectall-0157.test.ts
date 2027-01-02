import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createReviewController, createReviewPanel, REVIEW_MESSAGES } from '../../src/ui/review-panel';
import type { ReviewItem } from '../../src/lib/review-changes';

// 0157: LOW-1035-1 모두 되돌리기를 항목별(뒤→앞)로 · OBS-1045-1 빈 상태 문구 정리. 무료 · 게이트 없음.
class Node0 {
  children: Node0[] = [];
  textContent = '';
  className = '';
  type = '';
  checked = false;
  disabled = false;
  hidden = false;
  attrs: Record<string, string> = {};
  listeners: Record<string, Array<() => void>> = {};
  constructor(public tag: string) {}
  append(...n: Node0[]) { this.children.push(...n); }
  replaceChildren(...n: Node0[]) { this.children = n; }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  addEventListener(t: string, f: () => void) { (this.listeners[t] ??= []).push(f); }
  click() { (this.listeners.click ?? []).forEach((f) => f()); }
}
const g = globalThis as { document?: unknown };
let prev: unknown;
beforeAll(() => { prev = g.document; g.document = { createElement: (t: string) => new Node0(t) }; });
afterAll(() => { g.document = prev; });

const paste = (id: string, start: number, inserted: string): ReviewItem => ({
  id,
  actor: { actorId: 'paste', actorType: 'human', color: 'accent', label: '붙여넣기' },
  range: { start, end: start + inserted.length },
  kind: 'insert',
  source: 'paste',
  at: 1,
  removed: '',
  inserted,
});

// 'P1 AAA MIDDLE BBB P2': MIDDLE(7..13)이 잠긴 구역. 붙여넣기 'P1 '(0..3) · ' P2'(17..20).
const TEXT = 'P1 AAA MIDDLE BBB P2';
function lockedGuard(getText: () => string) {
  // 새 본문에서 바뀐 구간이 현재 잠긴 구역(MIDDLE 위치)을 건드리면 거부.
  return (next: string): boolean => {
    const cur = getText();
    let a = 0;
    while (a < cur.length && a < next.length && cur[a] === next[a]) a++;
    let b = 0;
    while (b < cur.length - a && b < next.length - a && cur[cur.length - 1 - b] === next[next.length - 1 - b]) b++;
    const z = cur.indexOf('MIDDLE');
    return !(a < z + 6 && z < cur.length - b);
  };
}

describe('0157 rejectAll per item', () => {
  it('two pastes around a locked zone: 모두 되돌리기 restores both (no false LOCKED)', () => {
    let text = TEXT;
    const writes: string[] = [];
    const get = () => text;
    const ctl = createReviewController({ getText: get, setText: (t) => { text = t; writes.push(t); }, canSetText: lockedGuard(get) });
    expect(ctl.add(paste('p1', 0, 'P1 '))).toBeNull();
    expect(ctl.add(paste('p2', 17, ' P2'))).toBeNull();
    expect(ctl.rejectAll()).toBe(REVIEW_MESSAGES.ALL_REJECTED);
    expect(text).toBe('AAA MIDDLE BBB');
    // 항목마다 따로 쓴다(뒤→앞): 사이 구역 위치를 작은 편집 둘로 옮길 수 있다.
    expect(writes).toEqual(['P1 AAA MIDDLE BBB', 'AAA MIDDLE BBB']);
    expect(ctl.pending().length).toBe(0);
  });

  it('only the item that really touches a locked zone stays; others are undone; says LOCKED', () => {
    let text = 'xx MIDDLE yy';
    const get = () => text;
    const ctl = createReviewController({ getText: get, setText: (t) => { text = t; }, canSetText: lockedGuard(get) });
    ctl.add(paste('a', 0, 'xx ')); // 잠긴 구역 밖
    ctl.add(paste('b', 3, 'MIDDLE')); // 잠긴 구역 자체
    expect(ctl.rejectAll()).toBe(REVIEW_MESSAGES.LOCKED);
    expect(text).toBe('MIDDLE yy');
    expect(ctl.pending().map((i) => i.id)).toEqual(['b']);
    expect(ctl.pending()[0].range).toEqual({ start: 0, end: 6 });
  });

  it('panel: empty-state message is cleared once a row appears, and comes back when empty', () => {
    let text = 'ab NEW cd';
    const ctl = createReviewController({ getText: () => text, setText: (t) => { text = t; } });
    const p = createReviewPanel(ctl, { onStatus: () => {} });
    const status = (p.el as unknown as Node0).children[4];
    expect(status.textContent).toBe(REVIEW_MESSAGES.EMPTY);
    ctl.add(paste('p1', 3, 'NEW'));
    p.refresh();
    expect(status.textContent).toBe('');
    ctl.rejectAll();
    status.textContent = '';
    p.refresh();
    expect(status.textContent).toBe(REVIEW_MESSAGES.EMPTY);
  });

  it('a newer status message is kept when rows exist', () => {
    let text = 'ab NEW cd XY';
    const ctl = createReviewController({ getText: () => text, setText: (t) => { text = t; } });
    const p = createReviewPanel(ctl, { onStatus: () => {} });
    const el = p.el as unknown as Node0;
    ctl.add(paste('p1', 3, 'NEW'));
    ctl.add(paste('p2', 10, 'XY'));
    p.refresh();
    el.children[5].children[0].children[2].click();
    expect(el.children[4].textContent).toBe(REVIEW_MESSAGES.REJECTED);
  });
});
