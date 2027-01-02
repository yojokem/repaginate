import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFindPanel, createFindReplaceController, findMatches } from '../../src/ui/find-replace';

// 0165: 찾기·바꾸기 '단어 단위' 옵션. 앞뒤가 글자·숫자·_ 가 아닌 곳만 찾는다(한글 포함). 무료 · 게이트 0.
type L = (e: { preventDefault(): void }) => void;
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
  fire(t: string) { for (const f of this.on[t] ?? []) f({ preventDefault() {} }); }
}
const g = globalThis as { document?: unknown };
let prev: unknown;
beforeAll(() => { prev = g.document; g.document = { createElement: (t: string) => new N(t) }; });
afterAll(() => { g.document = prev; });

const starts = (r: ReturnType<typeof findMatches>) => (r.ok ? r.matches.map((m) => m.start) : r.error);

describe('0165 단어 단위 찾기', () => {
  it('영문: cat 은 cat 만 찾고 category·scat 은 건너뛴다', () => {
    const t = 'cat category scat cat_x cat.';
    expect(starts(findMatches(t, 'cat'))).toEqual([0, 4, 14, 18, 24]);
    expect(starts(findMatches(t, 'cat', { wholeWord: true }))).toEqual([0, 24]);
  });

  it('한글·숫자도 글자로 본다: 장 은 따로 선 장만 찾는다', () => {
    const t = '1 장 · 장면 · 2장 · 장.';
    expect(starts(findMatches(t, '장', { wholeWord: true }))).toEqual([2, 16]);
  });

  it('정규식과 함께 써도 캡처 번호가 그대로다', () => {
    const r = findMatches('v1 v22 xv3', 'v(\\d+)', { regex: true, wholeWord: true });
    expect(r.ok && r.matches.map((m) => m.groups[1])).toEqual(['1', '22']);
    expect(starts(findMatches('xit is', 'is|it', { regex: true, wholeWord: true }))).toEqual([4]);
  });

  it('패널에 단어 단위 칸이 있고 켜면 바로 다시 센다', () => {
    const text = 'cat category cat';
    const ctl = createFindReplaceController({ getText: () => text, applyEdit: () => true, isLocked: () => false });
    const panel = createFindPanel(ctl, { getSelection: () => ({ start: 0, end: 0 }) });
    const [row1, , row3] = (panel.el as unknown as N).children;
    const q = row1!.children[0]!;
    const count = row1!.children[1]!;
    const ww = row3!.children[2]!;
    expect(ww.children[1]!.textContent).toBe('단어 단위');
    panel.open();
    q.value = 'cat';
    ww.children[0]!.fire('change');
    expect(count.textContent).toBe('1/3');
    ww.children[0]!.checked = true;
    ww.children[0]!.fire('change');
    expect(count.textContent).toBe('1/2');
    expect(ctl.state().wholeWord).toBe(true);
  });
});
