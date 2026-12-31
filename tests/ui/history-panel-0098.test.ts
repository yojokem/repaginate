import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHistoryPanel, type HistoryController, type HistoryRow } from '../../src/ui/history-panel';

// 0098: 패널 DOM 클릭 경로(지금 기록 · 복원 · 지우기 · confirm 취소). deps 0이라 최소 document 대역을 쓴다.
class Node0 {
  children: Node0[] = [];
  textContent = '';
  className = '';
  type = '';
  attrs: Record<string, string> = {};
  private handlers: Record<string, Array<() => void>> = {};
  constructor(public tag: string) {}
  append(...n: Node0[]) { this.children.push(...n); }
  replaceChildren(...n: Node0[]) { this.children = n; }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  addEventListener(t: string, f: () => void) { (this.handlers[t] ??= []).push(f); }
  click() { (this.handlers.click ?? []).forEach((f) => f()); }
}
const g = globalThis as { document?: unknown };
let prev: unknown;
beforeAll(() => { prev = g.document; g.document = { createElement: (t: string) => new Node0(t) }; });
afterAll(() => { g.document = prev; });
const tick = () => new Promise((r) => setTimeout(r, 0));

function fakeCtl() {
  const calls: string[] = [];
  let rows: HistoryRow[] = [{ id: 'r1', createdAt: 0, preset: '2col', bytes: 3, added: 2, removed: 1 }];
  const ctl = {
    snapshot: async () => { calls.push('snapshot'); return '기록했어요'; },
    restore: async (id: string) => { calls.push(`restore:${id}`); return '복원했어요'; },
    remove: async (id: string) => { calls.push(`remove:${id}`); rows = []; return '지웠어요'; },
    rows: () => rows,
    status: () => (rows.length ? `기록 ${rows.length}건` : '기록 없음'),
  } as unknown as HistoryController;
  return { ctl, calls };
}

describe('0098 history panel DOM paths and a11y', () => {
  it('save, restore, remove with confirm; row buttons carry aria-label; status is aria-live', async () => {
    const { ctl, calls } = fakeCtl();
    const said: string[] = [];
    let allow = false;
    const p = createHistoryPanel(ctl, { now: () => 30_000, confirmRemove: () => allow, onStatus: (m) => said.push(m) });
    p.refresh();
    const el = p.el as unknown as Node0;
    const [summary, saveBtn, status, list] = el.children;
    expect(summary.textContent).toBe('버전 기록');
    expect(status.attrs['aria-live']).toBe('polite');
    expect(status.textContent).toBe('기록 1건');
    const [, back, del] = list.children[0].children;
    expect(back.attrs['aria-label']).toBe('방금 · +2 -1줄 복원');
    expect(del.attrs['aria-label']).toBe('방금 · +2 -1줄 지우기');

    saveBtn.click(); await tick();
    back.click(); await tick();
    del.click(); await tick();
    expect(calls).toEqual(['snapshot', 'restore:r1']);
    allow = true;
    del.click(); await tick();
    expect(calls).toEqual(['snapshot', 'restore:r1', 'remove:r1']);
    expect(said).toEqual(['기록했어요', '복원했어요', '지웠어요']);
    expect(list.children.length).toBe(0);
  });

  it('styles give history controls 40px touch targets and keep-all wrapping', () => {
    const css = readFileSync('src/ui/styles.css', 'utf8');
    const block = css.slice(css.indexOf('/* 0098'));
    expect(block).toMatch(/\.rp-history summary \{[^}]*min-height: 40px/);
    expect(block).toMatch(/\.rp-history button \{[^}]*min-height: 40px/);
    expect(block).toMatch(/\.rp-history \{[^}]*word-break: keep-all/);
    expect(block).toMatch(/\.rp-history-list li \{[^}]*flex-wrap: wrap/);
  });
});
