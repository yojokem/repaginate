import { describe, expect, it } from 'vitest';
import {
  buildOutlinePanel,
  cleanPastedText,
  outlineJumpRange,
  renderRescueBadge,
  RESCUE_BADGE_TITLE,
  type MiniDocument,
  type MiniElement,
} from '../../src/ui/wire-ready';

function fakeDoc(): MiniDocument {
  return {
    createElement(tag: string): MiniElement {
      const el = {
        tag,
        className: '',
        textContent: null as string | null,
        attrs: {} as Record<string, string>,
        children: [] as MiniElement[],
        setAttribute(n: string, v: string) {
          el.attrs[n] = v;
        },
        appendChild(c: MiniElement) {
          el.children.push(c);
          return c;
        },
      };
      return el;
    },
  };
}

describe('0013c cleanPastedText', () => {
  it('0건이면 badge null·원문 그대로', () => {
    const s = '# 제목\n\n본문 [링크](https://example.com/a)';
    expect(cleanPastedText(s)).toEqual({ markdown: s, badge: null });
  });
  it('노션 링크 꼬리 정리 건수만 표시', () => {
    const id = 'a'.repeat(32);
    const v = cleanPastedText(`[문서](페이지%20${id}.md)`);
    expect(v.markdown).toBe('[문서](페이지.md)');
    expect(v.badge?.total).toBe(1);
    expect(v.badge?.parts).toEqual([{ kind: 'notion_id', count: 1, label: '링크 주소' }]);
    expect(v.badge?.detail).toBe('링크 주소 1건을 다듬었습니다');
    expect(v.badge?.title).toBe(RESCUE_BADGE_TITLE);
  });
  it('코드 펜스 안은 건드리지 않음', () => {
    const id = 'b'.repeat(32);
    const s = '```\n[x](p%20' + id + '.md)\n```';
    expect(cleanPastedText(s).badge).toBeNull();
  });
});

describe('0013c buildOutlinePanel', () => {
  it('H1~H3만, 이스케이프된 HTML', () => {
    const v = buildOutlinePanel('# A & "q"\n## B\n#### D\n```\n# 펜스\n```');
    expect(v.items.map((x) => x.level)).toEqual([1, 2]);
    expect(v.html).toContain('A &amp; &quot;q&quot;');
    expect(v.empty).toBe(false);
  });
  it('제목 없으면 empty·html 빈 문자열', () => {
    expect(buildOutlinePanel('본문만')).toMatchObject({ empty: true, html: '' });
  });
});

describe('0013c renderRescueBadge', () => {
  it('null이면 요소 0', () => {
    expect(renderRescueBadge(fakeDoc(), null)).toBeNull();
  });
  it('textContent로만 문구 삽입', () => {
    const v = cleanPastedText(`[x](p%20${'c'.repeat(32)}.md)`);
    const el = renderRescueBadge(fakeDoc(), v.badge) as unknown as {
      className: string;
      attrs: Record<string, string>;
      children: { textContent: string }[];
    };
    expect(el.className).toBe('rescue-badge');
    expect(el.attrs.role).toBe('status');
    expect(el.children.map((c) => c.textContent)).toEqual([RESCUE_BADGE_TITLE, '링크 주소 1건을 다듬었습니다']);
  });
});

describe('0013h outlineJumpRange (LOW-386-2)', () => {
  const md = '본문\r\n# 가 나\n\n## B & "c"\n## B & "c"';
  const { items } = buildOutlinePanel(md);
  it('href id → 편집기 제목 줄 범위(CRLF 정규화)', () => {
    const norm = md.replace(/\r\n?/g, '\n');
    const r = outlineJumpRange(norm, items, `#${encodeURIComponent(items[0].id)}`);
    expect(r && norm.slice(r.start, r.end)).toBe('# 가 나');
    const r2 = outlineJumpRange(norm, items, `#${encodeURIComponent(items[2].id)}`);
    expect(r2 && r2.start).toBe(norm.lastIndexOf('## B'));
  });
  it('모르는 id·잘못된 인코딩·# 없음 → null', () => {
    expect(outlineJumpRange(md, items, '#nope')).toBeNull();
    expect(outlineJumpRange(md, items, '#%E0%A4%A')).toBeNull();
    expect(outlineJumpRange(md, items, 'x')).toBeNull();
  });
});
