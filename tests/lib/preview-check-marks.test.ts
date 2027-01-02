import { describe, expect, it } from 'vitest';
import { renderPreviewHtml } from '../../src/lib/rpage-preview-html';

describe('LOW-1304-2 preview.html 체크 표시', () => {
  it('PDF 와 같은 ■·□ 를 쓴다', () => {
    const ir = { zones: [{ order: 0, columns: 1, blocks: [{ type: 'list', ordered: false, items: [{ checked: true, inlines: [] }, { checked: false, inlines: [] }] }] }] };
    const html = renderPreviewHtml(ir as never, { title: 't', language: 'ko', columns: 1 });
    expect(html).toContain('<li>■ </li><li>□ </li>');
    expect(html).not.toMatch(/[☑☐]/);
  });
});
