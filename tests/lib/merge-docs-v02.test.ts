import { describe, it, expect } from 'vitest';
import { mergeDocuments, chapterTitle, MERGE_SEPARATOR, MAX_MERGE_FILES } from '../../src/lib/merge-docs';
import { MAX_INPUT_BYTES, markdownToTypst } from '../../src/core/transpile';

describe('v02 mergeDocuments', () => {
  it('sorts by filename with numeric order and joins with pagebreak', () => {
    const r = mergeDocuments([
      { name: '10-end.md', text: '# End\nz' },
      { name: '2-mid.md', text: '# Mid\ny' },
      { name: '1-start.md', text: '# Start\nx' },
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.markdown).toBe(['# Start\nx', '# Mid\ny', '# End\nz'].join(MERGE_SEPARATOR) + '\n');
    expect(r.chapters).toEqual(['1-start', '2-mid', '10-end']);
  });

  it('adds filename H1 only when no H1 outside code fences', () => {
    const r = mergeDocuments([
      { name: 'a.txt', text: '본문만' },
      { name: 'b.md', text: '```\n# not heading\n```\n본문' },
      { name: 'c.md', text: '## sub\n# Real' },
    ]);
    if (!r.ok) throw new Error('expected ok');
    const parts = r.markdown.trimEnd().split(MERGE_SEPARATOR);
    expect(parts[0]).toBe('# a\n\n본문만');
    expect(parts[1].startsWith('# b\n\n```')).toBe(true);
    expect(parts[2]).toBe('## sub\n# Real');
  });

  it('normalizes BOM/CRLF, skips empty docs, rejects empty set', () => {
    const r = mergeDocuments([{ name: 'x.md', text: '\uFEFF# X\r\nline\r\n\r\n' }, { name: 'y.md', text: '  \n' }]);
    if (!r.ok) throw new Error('expected ok');
    expect(r.markdown).toBe('# X\nline\n');
    expect(mergeDocuments([{ name: 'e.md', text: '' }])).toEqual({ ok: false, reason: 'empty', bytes: 0 });
  });

  it('rejects over MAX_MERGE_FILES and over 65,536 B without truncating', () => {
    const many = Array.from({ length: MAX_MERGE_FILES + 1 }, (_, i) => ({ name: `${i}.md`, text: 'a' }));
    expect(mergeDocuments(many)).toMatchObject({ ok: false, reason: 'too-many' });
    const big = mergeDocuments([{ name: 'a.md', text: '# A\n' + 'x'.repeat(MAX_INPUT_BYTES) }]);
    expect(big).toMatchObject({ ok: false, reason: 'too-large' });
    if (!big.ok) expect(big.bytes).toBeGreaterThan(MAX_INPUT_BYTES);
  });

  it('chapterTitle strips path, extension, control chars', () => {
    expect(chapterTitle('dir/sub\\03-장.MD', 0)).toBe('03-장');
    expect(chapterTitle('\u0001.md', 4)).toBe('Chapter 5');
  });

  it('merged output transpiles with pagebreaks between chapters', () => {
    const r = mergeDocuments([{ name: 'a.md', text: 'one' }, { name: 'b.md', text: 'two' }]);
    if (!r.ok) throw new Error('expected ok');
    const typ = markdownToTypst(r.markdown);
    expect(typ.match(/#pagebreak\(weak: true\)/g)?.length).toBe(1);
  });
});
