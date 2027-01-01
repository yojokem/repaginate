import { describe, it, expect } from 'vitest';
import { runPreflight, applyPreflightFix, type PreflightEdit, type PreflightIssue } from '../../src/ui/preflight';

function fix(text: string, id: string, locked: (r: { start: number; end: number }) => boolean = () => false) {
  const issue = runPreflight(text).find((i) => i.id === id) as PreflightIssue;
  let t = text;
  const r = applyPreflightFix(issue, locked, (e: PreflightEdit) => {
    t = t.slice(0, e.start) + e.insert + t.slice(e.end);
    return true;
  });
  return { t, r };
}

describe('0155 원고 점검 확장: 닫히지 않은 코드 블록 · 제목 단계 건너뜀 (free, no gate, no .rpage)', () => {
  it('closed fences and stepwise headings stay clean', () => {
    expect(runPreflight('# 가\n\n본문.\n\n## 나\n\n```\ncode\n```\n\n### 다\n\n끝.')).toEqual([]);
  });

  it('flags an unclosed ``` fence first and closes it with one click', () => {
    const src = '# 가\n\n본문.\n\n```js\nconst a = 1;\n\n## 이건 제목이어야 함';
    const issues = runPreflight(src);
    expect(issues[0].id).toBe('open-fence');
    expect(issues[0].fixable).toBe(true);
    const { t, r } = fix(src, 'open-fence');
    expect(t).toBe(src + '\n```');
    expect(r).toEqual({ applied: 1, skipped: 0 });
    expect(runPreflight(t).find((i) => i.id === 'open-fence')).toBeUndefined();
  });

  it('closes ~~~ with ~~~ and does not add an extra newline when text ends with one', () => {
    const { t } = fix('가.\n\n~~~\nx\n', 'open-fence');
    expect(t).toBe('가.\n\n~~~\nx\n~~~');
  });

  it('skips the fix when the end is locked', () => {
    const { t, r } = fix('```\nx', 'open-fence', () => true);
    expect(t).toBe('```\nx');
    expect(r).toEqual({ applied: 0, skipped: 1 });
  });

  it('reports heading level skips (report only, no edits), not going back up', () => {
    const src = '# 가\n\n본문.\n\n### 다\n\n본문.\n\n# 라\n\n본문.\n\n## 마\n\n본문.';
    const skip = runPreflight(src).find((i) => i.id === 'heading-skip')!;
    expect(skip.count).toBe(1);
    expect(skip.fixable).toBe(false);
    expect(skip.edits).toEqual([]);
    expect(skip.first).toBe(src.indexOf('### 다'));
  });

  it('ignores # lines inside a fence for heading skips', () => {
    expect(runPreflight('# 가\n\n본문.\n\n```\n### 주석\n```\n').find((i) => i.id === 'heading-skip')).toBeUndefined();
  });
});
