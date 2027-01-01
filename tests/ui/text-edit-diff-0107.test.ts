import { describe, expect, it } from 'vitest';
import { diffTextEditAt } from '../../src/ui/text-edit-diff';

// 0107 LOW-947-1: caret이 서러게이트 쌍 한가운데여도 구간 끝이 쌍을 가르지 않는다.
const mid = (t: string, i: number) =>
  i > 0 && i < t.length && /[\uD800-\uDBFF]/.test(t[i - 1]) && /[\uDC00-\uDFFF]/.test(t[i]);
const apply = (p: string, s: number, e: number, n: string, ins: number, start: number) => p.slice(0, s) + n.slice(start, start + ins) + p.slice(e);

describe('0107 diffTextEditAt surrogate guard', () => {
  it('947 반례: caret 8은 쌍 중간이라 옮기지 않는다', () => {
    const prev = '\u{1F600}';
    const next = '\u{1F600}b\u{1F600}ax\u{1F600}';
    const d = diffTextEditAt(prev, next, 8)!;
    expect(mid(prev, d.edit.start) || mid(prev, d.edit.end)).toBe(false);
    expect(apply(prev, d.edit.start, d.edit.end, next, d.insertedLength, d.edit.start)).toBe(next);
  });
  it('무작위 caret 2만 건 위반 0', () => {
    const al = ['a', 'b', 'x', '\u{1F600}', '\u{1F389}'];
    let seed = 7;
    const r = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    const w = () => Array.from({ length: r(8) }, () => al[r(al.length)]).join('');
    let bad = 0;
    for (let k = 0; k < 20000; k++) {
      const prev = w(); const next = w();
      const d = diffTextEditAt(prev, next, r(next.length + 2));
      if (!d) continue;
      const s = d.edit.start; const e = d.edit.end;
      if (apply(prev, s, e, next, d.insertedLength, s) !== next) bad++;
      if (mid(prev, s) || mid(prev, e) || mid(next, s) || mid(next, s + d.insertedLength)) bad++;
    }
    expect(bad).toBe(0);
  });
});
