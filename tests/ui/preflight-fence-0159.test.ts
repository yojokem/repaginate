import { describe, it, expect } from 'vitest';
import { runPreflight, applyPreflightFix, type PreflightEdit, type PreflightIssue } from '../../src/ui/preflight';

function fixOpenFence(text: string) {
  const issue = runPreflight(text).find((i) => i.id === 'open-fence') as PreflightIssue;
  let t = text;
  applyPreflightFix(issue, () => false, (e: PreflightEdit) => {
    t = t.slice(0, e.start) + e.insert + t.slice(e.end);
    return true;
  });
  return t;
}

describe('0159 원고 점검: 4개 이상 펜스·다른 문자 펜스 (LOW-1117-1, free, no gate, no .rpage)', () => {
  it('a 4-backtick block with an inner ``` line stays closed and clean', () => {
    const src = '# 가\n\n본문.\n\n````md\n```js\nx\n```\n````\n\n끝.';
    expect(runPreflight(src)).toEqual([]);
  });

  it('an unclosed 4-backtick fence is closed with 4 backticks', () => {
    const src = '가.\n\n````\n```\nx';
    expect(runPreflight(src)[0].id).toBe('open-fence');
    const t = fixOpenFence(src);
    expect(t).toBe(src + '\n````');
    expect(runPreflight(t).find((i) => i.id === 'open-fence')).toBeUndefined();
  });

  it('``` does not close a ~~~ block, and a closing line with text after it does not close', () => {
    expect(runPreflight('~~~\n```\nx').find((i) => i.id === 'open-fence')).toBeDefined();
    expect(runPreflight('```\nx\n``` 꼬리').find((i) => i.id === 'open-fence')).toBeDefined();
    expect(runPreflight('~~~~\nx\n~~~~~').find((i) => i.id === 'open-fence')).toBeUndefined();
  });
});
