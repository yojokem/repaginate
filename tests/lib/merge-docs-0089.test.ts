import { describe, it, expect } from 'vitest';
import {
  exportMergedBook,
  mergedBookFileName,
  MERGE_FAIL_MESSAGES,
  MERGE_SEPARATOR,
  MAX_MERGE_FILES,
} from '../../src/lib/merge-docs';
import { parseRpage, SAVE_TOO_LARGE_MESSAGE } from '../../src/lib/rpage-io';
import { MAX_INPUT_BYTES } from '../../src/core/transpile';

const NOW = new Date('2027-01-01T03:00:00Z');

describe('0089 exportMergedBook (1권 Export)', () => {
  it('serializes merged chapters as one .rpage that round-trips', () => {
    const r = exportMergedBook(
      [
        { name: '2-b.md', text: '# B\nb' },
        { name: '1-a.md', text: 'a' },
      ],
      { preset: 'report', now: NOW },
    );
    if (!r.ok) throw new Error('expected ok');
    expect(r.fileName).toBe('repaginate-book-20270101.rpage');
    expect(r.chapters).toEqual(['1-a', '2-b']);
    const back = parseRpage(r.json);
    expect(back.preset).toBe('report');
    expect(back.markdown).toBe(['# 1-a\n\na', '# B\nb'].join(MERGE_SEPARATOR) + '\n');
    expect(back.forwardCompat).toBe(false);
  });

  it('keeps valid layout and hf, drops invalid ones, never writes meta', () => {
    const r = exportMergedBook([{ name: 'a.md', text: 'x' }], {
      preset: 'book',
      layout: { marginMm: 15, fontPt: 10 },
      hf: { header: 'H', numbering: 'n/total' },
      now: NOW,
    });
    if (!r.ok) throw new Error('expected ok');
    const obj = JSON.parse(r.json);
    expect(obj.preset).toBe('book');
    expect(obj.layout).toEqual({ marginMm: 15, fontPt: 10 });
    expect(obj.hf).toMatchObject({ header: 'H', numbering: 'n/total' });
    expect(obj.meta).toBeUndefined();
    const bad = exportMergedBook([{ name: 'a.md', text: 'x' }], {
      preset: '2col',
      layout: { marginMm: 99 as never, fontPt: 10 },
      now: NOW,
    });
    if (!bad.ok) throw new Error('expected ok');
    expect(JSON.parse(bad.json).layout).toBeUndefined();
  });

  it('maps merge failures to one message each, no truncation', () => {
    const empty = exportMergedBook([], { preset: 'report' });
    expect(empty).toMatchObject({ ok: false, reason: 'empty', message: MERGE_FAIL_MESSAGES.empty });
    const many = Array.from({ length: MAX_MERGE_FILES + 1 }, (_, i) => ({ name: `${i}.md`, text: 'a' }));
    expect(exportMergedBook(many, { preset: 'report' })).toMatchObject({ ok: false, reason: 'too-many' });
    const big = exportMergedBook([{ name: 'a.md', text: 'x'.repeat(MAX_INPUT_BYTES) }], { preset: 'report' });
    expect(big).toMatchObject({ ok: false, reason: 'too-large', message: MERGE_FAIL_MESSAGES['too-large'] });
    if (!big.ok) expect(big.bytes).toBeGreaterThan(MAX_INPUT_BYTES);
  });

  it('messages have no em/en dash and save-too-large reuses SAVE_TOO_LARGE_MESSAGE', () => {
    for (const m of Object.values(MERGE_FAIL_MESSAGES)) expect(/[\u2013\u2014]/.test(m)).toBe(false);
    expect(MERGE_FAIL_MESSAGES['save-too-large']).toBe(SAVE_TOO_LARGE_MESSAGE);
    expect(MERGE_FAIL_MESSAGES['too-large']).toContain('65,536');
  });

  it('file name uses UTC date', () => {
    expect(mergedBookFileName(new Date('2026-12-31T23:30:00Z'))).toBe('repaginate-book-20261231.rpage');
  });
});
