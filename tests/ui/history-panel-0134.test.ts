import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createHistoryPanel, historyRowText, type HistoryController, type HistoryRow } from '../../src/ui/history-panel';

// 0134: 행 글자·복원/지우기 aria-label이 같은 한 줄에서 나온다(행마다 1번 계산). 표시 변화 0.
class Node0 {
  children: Node0[] = [];
  textContent = '';
  className = '';
  type = '';
  attrs: Record<string, string> = {};
  constructor(public tag: string) {}
  append(...n: Node0[]) { this.children.push(...n); }
  replaceChildren(...n: Node0[]) { this.children = n; }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  addEventListener() {}
}
const g = globalThis as { document?: unknown };
let prev: unknown;
beforeAll(() => { prev = g.document; g.document = { createElement: (t: string) => new Node0(t) }; });
afterAll(() => { g.document = prev; });

describe('0134 history rows build their line once', () => {
  it('span text and both aria-labels share one line per row; now() read once per refresh', () => {
    const rows: HistoryRow[] = [
      { id: 'a', createdAt: 0, preset: '2col', bytes: 3, added: 2, removed: 1, label: '첫 기록' },
      { id: 'b', createdAt: 0, preset: '2col', bytes: 3, added: 0, removed: 4 },
    ];
    const ctl = { rows: () => rows, status: () => '기록 2건' } as unknown as HistoryController;
    let nowCalls = 0;
    const now = 2 * 3_600_000;
    const p = createHistoryPanel(ctl, { now: () => { nowCalls++; return now; }, onStatus: () => {} });
    p.refresh();
    expect(nowCalls).toBe(1);
    const list = (p.el as unknown as Node0).children[3];
    expect(list.children.length).toBe(2);
    list.children.forEach((li, i) => {
      const [span, back, del] = li.children;
      const line = historyRowText(rows[i], now);
      expect(span.textContent).toBe(line);
      expect(back.attrs['aria-label']).toBe(`${line} 복원`);
      expect(del.attrs['aria-label']).toBe(`${line} 지우기`);
    });
    expect(list.children[0].children[0].textContent).toBe('첫 기록 · 2시간 전 · +2 -1줄');
  });
});
