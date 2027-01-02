import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createFindPanel, createFindReplaceController, FIND_DEBOUNCE_MS } from '../../src/ui/find-replace';
import { WATCHDOG_MS, type ProbeWorker } from '../../src/ui/regex-guard';
import { expectProSwitchIntact } from '../helpers/pro-switch';

// 0151: 1081 실브라우저 회귀 2건 핫픽스. BUG-1081-1 찾기칸 input 배선 · BUG-1081-2 모바일 flex-shrink:0. 무료 · 게이트 0.
type L = (e: { key?: string; shiftKey?: boolean; preventDefault(): void }) => void;
class N {
  children: N[] = [];
  attrs: Record<string, string> = {};
  on: Record<string, L[]> = {};
  hidden = false; value = ''; checked = false; disabled = false;
  type = ''; className = ''; placeholder = ''; spellcheck = true; textContent = '';
  constructor(public tag: string) {}
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  append(...n: N[]) { this.children.push(...n); }
  addEventListener(t: string, f: L) { (this.on[t] ??= []).push(f); }
  focus() {} select() {}
  fire(t: string, e: Partial<{ key: string; shiftKey: boolean }> = {}) { for (const f of this.on[t] ?? []) f({ ...e, preventDefault() {} }); }
}
const g = globalThis as { document?: unknown };
let prev: unknown;
beforeAll(() => { prev = g.document; g.document = { createElement: (t: string) => new N(t) }; });
afterAll(() => { g.document = prev; });
afterEach(() => vi.useRealTimers());

function setup(text: string, withWorker = false) {
  const ctl = createFindReplaceController({ getText: () => text, applyEdit: () => true, isLocked: () => false });
  const workers: { w: ProbeWorker; posted: { id: number; pattern?: string }[] }[] = [];
  const panel = createFindPanel(ctl, {
    getSelection: () => ({ start: 0, end: 0 }),
    getText: () => text,
    ...(withWorker ? { makeProbeWorker: () => {
      const rec = { posted: [] as { id: number }[], w: null as unknown as ProbeWorker };
      rec.w = { onmessage: null, postMessage: (m) => rec.posted.push(m as { id: number }), terminate: () => {} };
      workers.push(rec);
      return rec.w;
    } } : {}),
  } as Parameters<typeof createFindPanel>[1]);
  const el = panel.el as unknown as N;
  const [row1, , row3] = el.children;
  const q = row1!.children[0]!;
  const count = row1!.children[1]!;
  const regexBox = row3!.children[0]!.children[0]!;
  panel.open();
  return { q, count, regexBox, workers };
}

describe('0151 BUG-1081-1 찾기칸 입력 배선', () => {
  it('찾기칸에 입력하면 디바운스 뒤 검색해 1/1을 보인다', () => {
    vi.useFakeTimers();
    const { q, count } = setup('첫째 장과 둘째');
    expect((q.on.input ?? []).length).toBe(1);
    q.value = '둘째';
    q.fire('input');
    vi.advanceTimersByTime(FIND_DEBOUNCE_MS - 1);
    expect(count.textContent).toBe('0/0');
    vi.advanceTimersByTime(1);
    expect(count.textContent).toBe('1/1');
  });

  it('워치독이 멈춘 식 뒤에도 새 식 입력으로 1/2까지 회복한다', async () => {
    vi.useFakeTimers();
    const { q, count, regexBox, workers } = setup('1장 22장', true);
    regexBox.checked = true;
    regexBox.fire('change');
    q.value = '(a|aa)+$';
    q.fire('input');
    await vi.advanceTimersByTimeAsync(FIND_DEBOUNCE_MS + WATCHDOG_MS);
    expect(count.textContent).toBe('0/0');
    q.value = '[0-9]+장';
    q.fire('input');
    await vi.advanceTimersByTimeAsync(FIND_DEBOUNCE_MS);
    const w = workers[workers.length - 1]!;
    const id = w.posted[w.posted.length - 1]!.id;
    w.w.onmessage!({ data: { id, ok: true } });
    await vi.advanceTimersByTimeAsync(0);
    expect(count.textContent).toBe('1/2');
  });
});

describe('0151 BUG-1081-2 모바일 찾기 패널 높이', () => {
  it('640px 이하 .rp-find:not([hidden])에 flex-shrink: 0이 있어 편집 열에서 찌그러지지 않는다', () => {
    const css = readFileSync('src/ui/styles.css', 'utf8');
    const block = css.slice(css.indexOf('/* 0147 '), css.indexOf('/* 0117:'));
    expect(block).toMatch(/@media \(max-width: 640px\) \{\s*\.rp-find:not\(\[hidden\]\) \{[^}]*max-height: 40vh; overflow-y: auto;[^}]*flex-shrink: 0;[^}]*\}/);
    expectProSwitchIntact();
  });
});
