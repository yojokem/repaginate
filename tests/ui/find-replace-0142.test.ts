import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  createFindReplaceController,
  expandReplacement,
  findMatches,
  FIND_MESSAGES,
  type FindReplaceDeps,
} from '../../src/ui/find-replace';

function harness(initial: string, locked: { start: number; end: number }[] = []) {
  let text = initial;
  let dones = 0;
  const overlaps = (r: { start: number; end: number }) => locked.some((z) => r.start < z.end && r.end > z.start);
  const deps: FindReplaceDeps = {
    getText: () => text,
    isLocked: overlaps,
    applyEdit: (r, insert) => {
      if (overlaps(r)) return false;
      text = text.slice(0, r.start) + insert + text.slice(r.end);
      return true;
    },
    done: () => {
      dones++;
    },
  };
  const ctl = createFindReplaceController(deps);
  return { ctl, get text() { return text; }, set text(v: string) { text = v; }, get dones() { return dones; } };
}

describe('0142 find/replace (free, no gate)', () => {
  it('finds literal case-insensitively by default, escapes regex chars, N/M counter', () => {
    const r = findMatches('a.b A.B axb', 'a.b');
    expect(r.ok && r.matches.map((m) => m.start)).toEqual([0, 4]);
    const h = harness('cat Cat CAT');
    h.ctl.setState({ query: 'cat' });
    expect(h.ctl.counter()).toBe('1/3');
    expect(h.ctl.next()).toBe('2/3');
    expect(h.ctl.prev()).toBe('1/3');
    expect(h.ctl.prev()).toBe('3/3');
    h.ctl.setState({ caseSensitive: true });
    expect(h.ctl.counter()).toBe('1/1');
  });

  it('regex with groups, named groups, $$ and $&; bad regex and empty matches are safe', () => {
    const r = findMatches('2027-01-05', '(?<y>\\d{4})-(\\d{2})-(\\d{2})', { regex: true });
    expect(r.ok).toBe(true);
    const m = r.ok ? r.matches[0]! : (null as never);
    expect(expandReplacement('$3/$2/$<y> [$&] $$', m, true)).toBe('05/01/2027 [2027-01-05] $');
    expect(expandReplacement('$1', m, false)).toBe('$1');
    expect(findMatches('abc', '(', { regex: true })).toEqual({ ok: false, error: FIND_MESSAGES.BAD_REGEX });
    const e = findMatches('abc', 'x*', { regex: true });
    expect(e.ok && e.matches.length).toBe(0);
    expect(findMatches('abc', '')).toEqual({ ok: false, error: FIND_MESSAGES.EMPTY_QUERY });
  });

  it('selection scope limits matches to the range', () => {
    const r = findMatches('aa aa aa', 'aa', { scope: { start: 2, end: 6 } });
    expect(r.ok && r.matches.map((m) => m.start)).toEqual([3]);
  });

  it('replaceAll skips locked zones, reports count, and 1-step undo restores text', () => {
    const h = harness('x y x y x', [{ start: 4, end: 5 }]);
    h.ctl.setState({ query: 'x', replacement: 'XX' });
    expect(h.ctl.replaceAll()).toBe('2곳을 바꿨어요. 잠긴 구역 1곳은 건너뛰었어요.');
    expect(h.text).toBe('XX y x y XX');
    expect(h.dones).toBe(1);
    expect(h.ctl.undo()).toBe(FIND_MESSAGES.UNDONE);
    expect(h.text).toBe('x y x y x');
    expect(h.ctl.undo()).toBe(FIND_MESSAGES.NO_UNDO);
  });

  it('replaceOne refuses locked match; undo refuses when text changed since', () => {
    const h = harness('ab ab', [{ start: 0, end: 2 }]);
    h.ctl.setState({ query: 'ab', replacement: 'c' });
    expect(h.ctl.replaceOne()).toBe(FIND_MESSAGES.LOCKED);
    expect(h.text).toBe('ab ab');
    h.ctl.next();
    expect(h.ctl.replaceOne()).toMatch(/^1곳을 바꿨어요\./);
    expect(h.text).toBe('ab c');
    h.text = 'ab c!';
    expect(h.ctl.undo()).toBe(FIND_MESSAGES.STALE);
    expect(h.text).toBe('ab c!');
  });

  it('regex replaceAll expands groups per match (surrogate-safe u flag)', () => {
    const h = harness('1장 😀 2장');
    h.ctl.setState({ query: '(\\d)장', replacement: '제$1장', regex: true });
    expect(h.ctl.replaceAll()).toBe('2곳을 바꿨어요.');
    expect(h.text).toBe('제1장 😀 제2장');
  });

  it('app.ts wires panel, Ctrl/Cmd+F only in editor or panel, no gate, no storage', () => {
    const app = readFileSync('src/ui/app.ts', 'utf8');
    const src = readFileSync('src/ui/find-replace.ts', 'utf8');
    expect(app.match(/createFindReplaceController\(/g)?.length).toBe(1);
    expect(app).toContain('editorCol.insertBefore(findPanel.el, textarea); // 0142');
    expect(app).toContain("e.key.toLowerCase() === 'f' && (e.target === textarea || findPanel.el.contains(e.target as Node))");
    expect(app).toContain('isLocked: (r) => zoneCtl.guard(r) !== null,');
    expect(app).toContain('findPanel.refresh(); // 0142');
    for (const bad of ['innerHTML', 'isPro', 'resolveFeatureGate', 'ENABLE_PRO_UI', 'localStorage', 'fetch(']) {
      expect(src).not.toContain(bad);
    }
  });
});
