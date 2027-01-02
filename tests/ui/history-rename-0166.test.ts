import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHistoryController, createHistoryPanel, HISTORY_MESSAGES, type HistoryController } from '../../src/ui/history-panel';
import type { HistoryStorage, Snapshot } from '../../src/lib/version-history';

// 0166: 버전 기록 1건에 이름 붙이기 · 바꾸기 · 지우기(빈 값). 내용·시각·순서 불변, 저장소에 반영.
function memStorage(init: Snapshot[]): HistoryStorage & { saved: Snapshot[][] } {
  const saved: Snapshot[][] = [];
  return { saved, load: async () => init, save: async (l) => { saved.push(l); } };
}
const snap = (id: string, label?: string): Snapshot => ({ id, createdAt: 1, preset: '2col', markdown: `# ${id}`, bytes: 3, hash: id, ...(label ? { label } : {}) });

describe('0166 history rename controller', () => {
  it('names, trims, caps 80 chars, clears on blank, keeps order and content', async () => {
    const st = memStorage([snap('a'), snap('b', '옛 이름')]);
    const ctl = createHistoryController({ storage: st, now: () => 10, getCurrent: () => ({ preset: '2col', markdown: '# a' }), setCurrent: () => {} });
    await ctl.init();
    expect(await ctl.rename('a', '  초고 완성  ')).toBe(HISTORY_MESSAGES.RENAMED);
    expect(ctl.rows().map((r) => [r.id, r.label])).toEqual([['a', '초고 완성'], ['b', '옛 이름']]);
    expect(await ctl.rename('b', '   ')).toBe(HISTORY_MESSAGES.UNNAMED);
    expect(ctl.rows()[1].label).toBeUndefined();
    expect('label' in st.saved[1][1]).toBe(false);
    await ctl.rename('a', 'x'.repeat(100));
    expect(ctl.rows()[0].label).toBe('x'.repeat(80));
    expect(st.saved.at(-1)![0].markdown).toBe('# a');
    expect(st.saved.at(-1)![0].createdAt).toBe(1);
  });
  it('unknown id returns NOT_FOUND and saves nothing', async () => {
    const st = memStorage([snap('a')]);
    const ctl = createHistoryController({ storage: st, now: () => 10, getCurrent: () => ({ preset: '2col', markdown: '' }), setCurrent: () => {} });
    await ctl.init();
    expect(await ctl.rename('zz', '이름')).toBe(HISTORY_MESSAGES.NOT_FOUND);
    expect(st.saved.length).toBe(0);
  });
});

class Node0 {
  children: Node0[] = [];
  textContent = '';
  className = '';
  type = '';
  value = '';
  maxLength = 0;
  focused = false;
  attrs: Record<string, string> = {};
  handlers: Record<string, ((e?: unknown) => void)[]> = {};
  constructor(public tag: string) {}
  append(...n: Node0[]) { this.children.push(...n); }
  replaceChildren(...n: Node0[]) { this.children = n; }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  addEventListener(t: string, f: (e?: unknown) => void) { (this.handlers[t] ??= []).push(f); }
  fire(t: string, e?: unknown) { (this.handlers[t] ?? []).forEach((f) => f(e)); }
  focus() { this.focused = true; }
}
const g = globalThis as { document?: unknown };
let prev: unknown;
beforeAll(() => { prev = g.document; g.document = { createElement: (t: string) => new Node0(t) }; });
afterAll(() => { g.document = prev; });
const tick = () => new Promise((r) => setTimeout(r, 0));
const key = (k: string) => ({ key: k, preventDefault() {} });

function fake() {
  const calls: string[] = [];
  const ctl = {
    rename: async (id: string, l: string) => { calls.push(`rename:${id}:${l}`); return '기록 이름을 바꿨어요.'; },
    rows: () => [{ id: 'r1', createdAt: 0, preset: '2col', bytes: 3, added: 1, removed: 0, label: '초안' }],
    status: () => '기록 1건',
  } as unknown as HistoryController;
  return { ctl, calls };
}

describe('0166 history rename panel', () => {
  it('row gets a 4th 이름 button; Enter saves once, blur after Enter does not save twice', async () => {
    const { ctl, calls } = fake();
    const said: string[] = [];
    const p = createHistoryPanel(ctl, { now: () => 0, onStatus: (m) => said.push(m) });
    p.refresh();
    const list = (p.el as unknown as Node0).children[3];
    const li = list.children[0];
    const [, , , nameBtn] = li.children;
    expect(nameBtn.textContent).toBe('이름');
    expect(nameBtn.attrs['aria-label']).toBe('초안 · 방금 · +1 -0줄 이름 붙이기');
    nameBtn.fire('click');
    const input = li.children[0];
    expect(input.tag).toBe('input');
    expect(input.value).toBe('초안');
    expect(input.maxLength).toBe(80);
    expect(input.focused).toBe(true);
    input.value = '최종본';
    input.fire('keydown', key('Enter'));
    input.fire('blur');
    await tick();
    expect(calls).toEqual(['rename:r1:최종본']);
    expect(said).toEqual(['기록 이름을 바꿨어요.']);
  });
  it('Escape cancels without saving and restores the row', async () => {
    const { ctl, calls } = fake();
    const p = createHistoryPanel(ctl, { now: () => 0, onStatus: () => {} });
    p.refresh();
    const list = (p.el as unknown as Node0).children[3];
    list.children[0].children[3].fire('click');
    const input = list.children[0].children[0];
    input.value = '버릴 이름';
    input.fire('keydown', key('Escape'));
    input.fire('blur');
    await tick();
    expect(calls).toEqual([]);
    expect(list.children[0].children[0].tag).toBe('span');
  });
  it('name input keeps 40px touch target in the 0098 block', () => {
    const css = readFileSync('src/ui/styles.css', 'utf8');
    const block = css.slice(css.indexOf('/* 0166'), css.indexOf('/* 0117'));
    expect(block).toMatch(/\.rp-history-name \{[^}]*min-height: 40px/);
  });
});
