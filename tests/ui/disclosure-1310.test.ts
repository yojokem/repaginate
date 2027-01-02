import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createDisclosure } from '../../src/ui/disclosure';

// 1310-클로드B [REVIEW] 1308-클로드F Dual Gate 1차 REJECT(차단 2) 수선 확인.
// 기존 tests/ui/*.test.ts의 손수 만든 mock들은 setAttribute·addEventListener만 있고
// dispatchEvent가 없다(그래서 zone-panel-0124는 el.fire('toggle')로 직접 부른다) — 여기서는
// 진짜 DOM처럼 addEventListener가 저장한 리스너를 dispatchEvent가 그대로 불러주는
// 최소 흉내를 따로 둬서, "클릭 없이 코드로 el.open을 바꿔도 summary를 누른 것과 같은 일이
// 일어나는지"(BLOCK-1310-2, 모바일 [구역] 탭 경로) 자체를 검증한다.
class FakeEl {
  attrs: Record<string, string> = {};
  private listeners: Record<string, Array<() => void>> = {};
  constructor(public tag: string) {}
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  removeAttribute(k: string) { delete this.attrs[k]; }
  getAttribute(k: string) { return this.attrs[k] ?? null; }
  addEventListener(t: string, f: () => void) { (this.listeners[t] ??= []).push(f); }
  dispatchEvent(ev: { type: string }) {
    (this.listeners[ev.type] ?? []).forEach((f) => f());
    return true;
  }
}
const fakeDoc = { createElement: (t: string) => new FakeEl(t) } as unknown as Document;

describe('1310-클로드B BLOCK-2 수선: 클릭 없이 el.open을 바꿔도 summary 클릭과 같다', () => {
  it('summary 클릭과 코드 직접 대입(app.ts의 모바일 [구역] 탭 경로) 둘 다 open 속성·aria-expanded·toggle을 같게 만든다', () => {
    const { el, summary } = createDisclosure(fakeDoc);
    const fakeEl = el as unknown as FakeEl;
    const fakeSummary = summary as unknown as FakeEl;
    let fired = 0;
    fakeEl.addEventListener('toggle', () => fired++);

    expect((el as unknown as { open: boolean }).open).toBe(false);
    expect(fakeEl.getAttribute('open')).toBeNull();

    // summary 클릭 경로
    fakeSummary.dispatchEvent({ type: 'click' });
    expect((el as unknown as { open: boolean }).open).toBe(true);
    expect(fakeEl.getAttribute('open')).toBe('');
    expect(fakeSummary.getAttribute('aria-expanded')).toBe('true');
    expect(fired).toBe(1);

    // 코드 직접 대입 경로: app.ts 836행 (zonePanel.el as HTMLDetailsElement).open = true와 같은 모양
    (el as unknown as { open: boolean }).open = false;
    expect(fakeEl.getAttribute('open')).toBeNull();
    expect(fakeSummary.getAttribute('aria-expanded')).toBe('false');
    expect(fired).toBe(2);

    (el as unknown as { open: boolean }).open = true;
    expect(fakeEl.getAttribute('open')).toBe('');
    expect(fired).toBe(3);

    // 같은 값을 다시 대입하면 쏘지 않는다(제자리 toggle 0)
    (el as unknown as { open: boolean }).open = true;
    expect(fired).toBe(3);
  });
});

describe('1310-클로드B BLOCK-1 수선: 닫힌 패널의 본문이 숨는다', () => {
  it('data-disclosure 훅과 숨김 CSS가 styles.css에 있다', () => {
    const css = readFileSync('src/ui/styles.css', 'utf8');
    expect(css).toMatch(/\[data-disclosure\]:not\(\[open\]\) > :not\(summary\) \{ display: none; \}/);
  });

  it('createDisclosure가 만든 el에 data-disclosure 속성이 있다(CSS 훅)', () => {
    const { el } = createDisclosure(fakeDoc);
    expect((el as unknown as FakeEl).getAttribute('data-disclosure')).toBe('');
  });
});
