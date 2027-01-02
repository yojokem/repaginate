import { describe, expect, it } from 'vitest';
import { buildMergeToc, exportMergedBook, mergeDocuments, MERGE_SEPARATOR, MERGE_TOC_TITLE } from '../../src/lib/merge-docs';
import { createMergeController } from '../../src/ui/merge-panel';

const docs = [
  { name: '02-body.md', text: '# 본론 #\n\n내용' },
  { name: '01-intro.md', text: '머리말' },
  { name: '03-code.md', text: '```\n# 코드 안 제목\n```\n본문' },
];

describe('0156 merge TOC', () => {
  it('is off by default (markdown unchanged)', () => {
    const r = mergeDocuments(docs);
    expect(r.ok && r.markdown.startsWith(`# ${MERGE_TOC_TITLE}`)).toBe(false);
  });

  it('prepends a numbered TOC page using real H1 text, filename otherwise', () => {
    const r = mergeDocuments(docs, { toc: true });
    if (!r.ok) throw new Error('fail');
    const first = r.markdown.split(MERGE_SEPARATOR)[0];
    expect(first).toBe(`# ${MERGE_TOC_TITLE}\n\n1. 01-intro\n2. 본론\n3. 03-code`);
    expect(r.chapters).toEqual(['01-intro', '02-body', '03-code']);
    expect(r.markdown.split(MERGE_SEPARATOR)).toHaveLength(4);
  });

  it('counts TOC bytes toward the 65,536 B limit', () => {
    const big = 'a'.repeat(65_536 - 40);
    expect(mergeDocuments([{ name: 'x.md', text: big }]).ok).toBe(true);
    const r = mergeDocuments([{ name: 'x.md', text: big }], { toc: true });
    expect(r.ok).toBe(false);
  });

  it('strips control chars and newlines from titles', () => {
    expect(buildMergeToc(['a\u0007b', ' c  d '])).toBe(`# ${MERGE_TOC_TITLE}\n\n1. a b\n2. c d`);
  });

  it('controller passes toc to preview and export', () => {
    let saved = '';
    const ctl = createMergeController({
      getIsPro: () => true,
      getPreset: () => 'report',
      getLayout: () => undefined,
      getHf: () => undefined,
      download: (json) => (saved = json),
    });
    ctl.add(docs);
    expect(ctl.preview().toc).toEqual([]);
    ctl.setToc(true);
    expect(ctl.toc()).toBe(true);
    expect(ctl.preview().toc).toEqual(['01-intro', '본론', '03-code']);
    ctl.exportBook();
    expect(saved).toContain(MERGE_TOC_TITLE);
    const book = exportMergedBook(docs, { preset: 'report', toc: true });
    expect(book.ok && book.chapters.length).toBe(3);
  });
});
