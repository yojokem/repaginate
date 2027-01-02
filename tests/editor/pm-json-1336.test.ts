import { describe, expect, it } from 'vitest';
import { blocksToPm, pmToBlocks } from '../../src/editor/adapter/pm-json';
import { markdownToBlocks } from '../../src/ir/markdown';

const MD = `# 제목

본문 **굵게** *기울임* \`코드\` [링크](https://example.com)

- [x] 한 일
- [ ] 남은 일
  - 하위

1. 하나

| 가 | 나 |
|:--|--:|
| 1 | 2 |

> 인용

\`\`\`js
a < b
\`\`\`

---

<!-- pagebreak -->`;

describe('1336 IR <-> ProseMirror JSON', () => {
  it('마크다운에서 만든 블록이 왕복해도 같다', () => {
    const blocks = markdownToBlocks(MD);
    expect(blocks.length > 6).toBe(true);
    expect(pmToBlocks(JSON.parse(JSON.stringify(blocksToPm(blocks))))).toEqual(blocks);
  });

  it('위험한 링크 · 모르는 노드 · 모르는 mark를 버린다', () => {
    const out = pmToBlocks({
      type: 'doc',
      content: [
        { type: 'iframe', attrs: { src: 'https://example.com' } },
        { type: 'constructor' },
        {
          type: 'paragraph',
          attrs: { id: 'a', onclick: 'x()' },
          content: [
            { type: 'image', attrs: { src: 'https://example.com/a.png' } },
            { type: 'text', text: '가', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] },
            { type: 'text', text: '나', marks: [{ type: 'blink' }] },
          ],
        },
      ],
    });
    expect(out).toEqual([{ id: 'a', type: 'paragraph', inlines: [{ text: '가나' }] }]);
  });

  it('겹치거나 빈 id는 새로 붙인다', () => {
    const p = { type: 'paragraph', attrs: { id: 'a' } };
    const ids = pmToBlocks({ type: 'doc', content: [p, p, { type: 'paragraph' }] }).map((b) => b.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids[0]).toBe('a');
  });

  it('LOW-1348-1 · 안전한 첫 링크만 남고, 위험한 링크가 뒤에 와도 href가 유지된다', () => {
    const link = (href: string) => ({ type: 'link', attrs: { href } });
    const [b] = pmToBlocks({
      type: 'doc',
      content: [{ type: 'paragraph', attrs: { id: 'a' }, content: [{ type: 'text', text: '가', marks: [link('https://a.example'), link('javascript:x'), link('https://b.example')] }] }],
    });
    expect(b!.inlines).toEqual([{ text: '가', marks: ['link'], href: 'https://a.example' }]);
  });

  it('LOW-1348-2 · 새 id가 뒤 블록의 id를 빼앗지 않는다', () => {
    const ids = pmToBlocks({ type: 'doc', content: [{ type: 'paragraph' }, { type: 'paragraph', attrs: { id: 'pm1' } }] }).map((b) => b.id);
    expect(ids).toEqual(['pm2', 'pm1']);
  });
});
