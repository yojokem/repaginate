import { describe, it, expect } from 'vitest';
import { markdownToTypst, PAGEBREAK_LINE } from '../../src/core/transpile';
import { parseRpage, parseLayout, buildRpagePayload } from '../../src/lib/rpage-io';
import { buildTypstPreamble, PRESET_BASELINE } from '../../src/templates/presets';

describe('298 #4 P1 manual page break', () => {
  it('emits #pagebreak for exact marker lines only', () => {
    const out = markdownToTypst('가\n<!-- pagebreak -->\n나\n  \\newpage  \n다');
    expect(out.split('\n').filter((l) => l === '#pagebreak(weak: true)')).toHaveLength(2);
  });
  it('keeps markers inside fences and inline text as-is', () => {
    const out = markdownToTypst('```\n<!-- pagebreak -->\n\\newpage\n```\n문장 <!-- pagebreak --> 중간');
    expect(out).not.toContain('#pagebreak');
    expect(out).toContain('```\n<!-- pagebreak -->\n\\newpage\n```');
  });
  it('does not treat other comments or near-misses as breaks', () => {
    for (const s of ['<!-- note -->', '<!-- pagebreak', '\\newpagex', 'x \\newpage']) {
      expect(PAGEBREAK_LINE.test(s)).toBe(false);
      expect(markdownToTypst(s)).not.toContain('#pagebreak');
    }
  });
});

describe('298 #4 P5 layout prefs', () => {
  it('parseLayout accepts only the fixed 3x3 values', () => {
    expect(parseLayout({ marginMm: 15, fontPt: 10 })).toEqual({ marginMm: 15, fontPt: 10 });
    expect(parseLayout({ marginMm: 13, fontPt: 10 })).toBeUndefined();
    expect(parseLayout({ marginMm: 15, fontPt: '10' })).toBeUndefined();
    expect(parseLayout([15, 10])).toBeUndefined();
    expect(parseLayout(null)).toBeUndefined();
  });
  it('parseRpage keeps valid layout and drops invalid without error', () => {
    const base = { schemaVersion: 1, app: 'repaginate', preset: 'report', markdown: 'x', updatedAt: '2026-12-28T00:00:00Z' };
    expect(parseRpage(JSON.stringify({ ...base, layout: { marginMm: 20, fontPt: 10.5 } })).layout).toEqual({ marginMm: 20, fontPt: 10.5 });
    const dropped = parseRpage(JSON.stringify({ ...base, layout: { marginMm: 99, fontPt: 1 } }));
    expect('layout' in dropped).toBe(false);
    expect(dropped.markdown).toBe('x');
  });
  it('buildRpagePayload writes layout only when valid', () => {
    expect(buildRpagePayload('2col', 'x').layout).toBeUndefined();
    expect(buildRpagePayload('2col', 'x', { marginMm: 12, fontPt: 9.5 }).layout).toEqual({ marginMm: 12, fontPt: 9.5 });
    // @ts-expect-error invalid value is dropped at runtime
    expect(buildRpagePayload('2col', 'x', { marginMm: 1, fontPt: 9.5 }).layout).toBeUndefined();
  });
  it('preamble uses golden baseline without layout and overrides with valid layout', () => {
    expect(buildTypstPreamble('report')).toContain(`margin: ${PRESET_BASELINE.report.margin}`);
    const out = buildTypstPreamble('report', false, { marginMm: 15, fontPt: 10 });
    expect(out).toContain('margin: (top: 15mm, bottom: 15mm, x: 15mm)');
    expect(out).toContain('size: 10pt');
    expect(out).not.toContain(PRESET_BASELINE.report.margin);
  });
});
