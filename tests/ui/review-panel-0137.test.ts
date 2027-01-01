import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createReviewController, createReviewPanel, reviewRowText, REVIEW_MESSAGES } from '../../src/ui/review-panel';
import type { ReviewItem } from '../../src/lib/review-changes';

// 0137: 변경 검토 패널 DOM + 컨트롤러 applyEdit/clear/canSetText. 무료 · 게이트 없음.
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

const paste = (id: string, start: number, removed: string, inserted: string): ReviewItem => ({
  id,
  actor: { actorId: 'paste', actorType: 'human', color: 'accent', label: '붙여넣기' },
  range: { start, end: start + inserted.length },
  kind: removed ? 'replace' : 'insert',
  source: 'paste',
  at: 1,
  removed,
  inserted,
});

function setup(initial: string, canSet?: (t: string) => boolean) {
  let text = initial;
  const ctl = createReviewController({ getText: () => text, setText: (t) => { text = t; }, canSetText: canSet });
  const statuses: string[] = [];
  const p = createReviewPanel(ctl, { onStatus: (m) => statuses.push(m) });
  const el = p.el as unknown as Node0;
  const [summary, , allAccept, allReject, status, list] = el.children;
  return { ctl, p, summary, allAccept, allReject, status, list, statuses, text: () => text, set: (t: string) => { text = t; } };
}

describe('0137 review panel', () => {
  it('empty state: message shown, list hidden, bulk buttons disabled, tracking off by default', () => {
    const s = setup('abc');
    expect(s.status.textContent).toBe(REVIEW_MESSAGES.EMPTY);
    expect(s.list.hidden).toBe(true);
    expect(s.allAccept.disabled).toBe(true);
    expect(s.allReject.disabled).toBe(true);
    expect(s.summary.textContent).toBe('변경 검토');
    expect(s.p.tracking()).toBe(false);
  });

  it('row 되돌리기 restores pre-paste text; row 반영 keeps text; list refreshes', () => {
    const s = setup('hello XYZ world');
    expect(s.ctl.add(paste('p1', 6, '', 'XYZ'))).toBeNull();
    s.p.refresh();
    expect(s.summary.textContent).toBe('변경 검토 · 1건');
    const [span, ok, no] = s.list.children[0].children;
    expect(span.textContent).toBe('붙여넣기 · "XYZ"');
    expect(ok.attrs['aria-label']).toBe('붙여넣기 · "XYZ" 반영');
    no.click();
    expect(s.text()).toBe('hello  world');
    expect(s.statuses.at(-1)).toBe(REVIEW_MESSAGES.REJECTED);
    expect(s.list.children.length).toBe(0);
    s.set('a Q b');
    s.ctl.add(paste('p2', 2, '', 'Q'));
    s.p.refresh();
    s.list.children[0].children[1].click();
    expect(s.text()).toBe('a Q b');
    expect(s.statuses.at(-1)).toBe(REVIEW_MESSAGES.ACCEPTED);
  });

  it('applyEdit shifts later items so 되돌리기 still works after typing before them', () => {
    const s = setup('ab NEW cd');
    s.ctl.add(paste('p1', 3, 'old', 'NEW'));
    s.set('XXab NEW cd');
    s.ctl.applyEdit({ start: 0, end: 0 }, 2);
    s.p.refresh();
    s.allReject.click();
    expect(s.text()).toBe('XXab old cd');
    expect(s.statuses.at(-1)).toBe(REVIEW_MESSAGES.ALL_REJECTED);
  });

  it('edit inside an item makes it STALE; 모두 반영 clears; clear() empties', () => {
    const s = setup('ab NEW cd');
    s.ctl.add(paste('p1', 3, '', 'NEW'));
    s.set('ab NzEW cd');
    s.ctl.applyEdit({ start: 4, end: 4 }, 1);
    s.p.refresh();
    s.list.children[0].children[2].click();
    expect(s.statuses.at(-1)).toBe(REVIEW_MESSAGES.STALE);
    expect(s.text()).toBe('ab NzEW cd');
    s.allAccept.click();
    expect(s.ctl.pending().length).toBe(0);
    s.ctl.add(paste('p3', 3, '', 'NzE'));
    s.ctl.clear();
    expect(s.ctl.pending().length).toBe(0);
  });

  it('canSetText false (locked zone) keeps text and item, says LOCKED', () => {
    const s = setup('ab NEW cd', () => false);
    s.ctl.add(paste('p1', 3, '', 'NEW'));
    s.p.refresh();
    s.list.children[0].children[2].click();
    expect(s.text()).toBe('ab NEW cd');
    expect(s.statuses.at(-1)).toBe(REVIEW_MESSAGES.LOCKED);
    expect(s.ctl.pending().length).toBe(1);
    expect(s.ctl.rejectAll()).toBe(REVIEW_MESSAGES.LOCKED);
  });

  it('row text flattens newlines and trims to 24 chars', () => {
    const it0 = paste('x', 0, '', 'line one\nline two is quite long here');
    expect(reviewRowText(it0)).toBe('붙여넣기 · "line one line two is qui…"');
  });
});
