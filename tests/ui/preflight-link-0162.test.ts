import { describe, it, expect } from 'vitest';
import { runPreflight, applyPreflightFix, type PreflightEdit, type PreflightIssue } from '../../src/ui/preflight';

function fix(text: string, locked: (r: { start: number; end: number }) => boolean = () => false) {
  const issue = runPreflight(text).find((i) => i.id === 'empty-link') as PreflightIssue;
  let t = text;
  const r = applyPreflightFix(issue, locked, (e: PreflightEdit) => {
    t = t.slice(0, e.start) + e.insert + t.slice(e.end);
    return true;
  });
  return { t, r };
}

describe('0162 원고 점검: 주소가 빈 링크·그림 (free, no gate, no .rpage)', () => {
  it('real links, images and inline code stay clean', () => {
    expect(runPreflight('# 가\n\n[홈](https://a.example) ![로고](logo.png) `[x]()` 끝.')).toEqual([]);
  });

  it('flags empty links and images, fixable, and keeps only the text', () => {
    const src = '# 가\n\n자세한 건 [여기]() 참고. ![표지]( ) 뒤.';
    const issue = runPreflight(src).find((i) => i.id === 'empty-link') as PreflightIssue;
    expect(issue.count).toBe(2);
    expect(issue.fixable).toBe(true);
    expect(issue.first).toBe(src.indexOf('[여기]'));
    const { t, r } = fix(src);
    expect(t).toBe('# 가\n\n자세한 건 여기 참고. 표지 뒤.');
    expect(r).toEqual({ applied: 2, skipped: 0 });
    expect(runPreflight(t)).toEqual([]);
  });

  it('ignores empty links inside fenced code', () => {
    expect(runPreflight('가.\n\n```\n[x]()\n```\n')).toEqual([]);
  });

  it('skips locked spots and counts them', () => {
    const { t, r } = fix('[a]() [b]()', (e) => e.start === 0);
    expect(t).toBe('[a]() b');
    expect(r).toEqual({ applied: 1, skipped: 1 });
  });
});
