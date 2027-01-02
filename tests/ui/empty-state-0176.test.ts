import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createEmptyState, syncEmptyState, EMPTY_STATE_COPY, FILE_OPEN_FAILED } from '../../src/ui/empty-state';

type Node = { tag: string; className: string; textContent: string; hidden: boolean; attrs: Record<string, string>; children: Node[] };
const doc = {
  createElement(tag: string) {
    const n: Node = { tag, className: '', textContent: '', hidden: false, attrs: {}, children: [] };
    return Object.assign(n, {
      setAttribute(k: string, v: string) { n.attrs[k] = v; },
      appendChild(c: Node) { n.children.push(c); return c; },
    }) as unknown as HTMLElement;
  },
};
const app = readFileSync('src/ui/app.ts', 'utf8');
const css = readFileSync('src/ui/styles.css', 'utf8');
const all = [EMPTY_STATE_COPY.title, ...EMPTY_STATE_COPY.steps, FILE_OPEN_FAILED].join('\n');

describe('0176 W3 빈 상태·첫 사용 안내·파일 열기 오류 문구', () => {
  it('안내 상자: 제목 1 + 단계 3, textContent만, 낭독 중복 0', () => {
    const el = createEmptyState(doc) as unknown as Node;
    expect(el.className).toBe('rp-empty-state');
    expect(el.attrs['aria-hidden']).toBe('true');
    expect(el.children[0].textContent).toBe(EMPTY_STATE_COPY.title);
    expect(el.children[1].tag).toBe('ol');
    expect(el.children[1].children.map((c) => c.textContent)).toEqual([...EMPTY_STATE_COPY.steps]);
  });
  it('공백뿐이면 보이고 글자가 있으면 숨김', () => {
    const el = { hidden: true };
    syncEmptyState(el, '  \n ');
    expect(el.hidden).toBe(false);
    syncEmptyState(el, '가');
    expect(el.hidden).toBe(true);
  });
  it('SSOT 금지 표현 0 · 고정 날짜·가격·100% 0', () => {
    expect(all).not.toMatch(/AI 연결|E2EE|앱스토어|Play|HWP|PPT|마인드|클라우드|동기화|100%|\$\d|\d+월 \d+일/);
  });
  it('app 배선: 미리보기에 붙이고 목차 갱신과 같은 자리에서 동기화 · 옛 오류 문구 0', () => {
    expect(app).toMatch(/previewWrap\.appendChild\(emptyState\)/);
    expect(app).toMatch(/outlinePanel\.hidden = view\.empty;\n\s+syncEmptyState\(emptyState, textarea\.value\);/);
    expect(app).not.toContain('파일을 불러올 수 없습니다.');
    expect(app.match(/FILE_OPEN_FAILED/g)?.length).toBe(3);
  });
  it('CSS: 토큰만 · 그림자·그라데이션·잠금 규칙 0 · 360px 이하 축소 · 0077보다 앞', () => {
    const start = css.indexOf('/* 0176 ');
    const block = css.slice(start, css.indexOf('/* 0077 '));
    expect(start).toBeGreaterThan(0);
    expect(block).toMatch(/\.rp-empty-state \{[^}]*position: absolute;[^}]*var\(--rp-bg\)/);
    expect(block).toMatch(/\.rp-empty-state\[hidden\] \{ display: none; \}/);
    expect(block).toMatch(/@media \(max-width: 360px\)/);
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,6}\b|box-shadow|gradient|pointer-events|user-select|!important|url\(/);
  });
});
