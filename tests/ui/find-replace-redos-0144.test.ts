import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { checkRegexSafety, createRegexProbe, debounce, MAX_REGEX_SOURCE, WATCHDOG_MS, type ProbeWorker } from '../../src/ui/regex-guard';
import { createFindReplaceController, findMatches, FIND_MESSAGES } from '../../src/ui/find-replace';

afterEach(() => vi.useRealTimers());

describe('0144 ReDoS guard for find/replace (free, no gate)', () => {
  it('rejects nested quantifiers and overlong sources before running them', () => {
    for (const p of ['(a+)+$', '(\\w+\\s?)+$', '(a*)*b', '((ab)+)+', '(a+){2,}', '(?:x+y?)*z', '(a|b+)+c']) {
      expect(checkRegexSafety(p)).toEqual({ ok: false, reason: 'nested-quantifier' });
    }
    expect(checkRegexSafety('a'.repeat(MAX_REGEX_SOURCE + 1))).toEqual({ ok: false, reason: 'too-long' });
    for (const p of ['\\d+장', '(?<y>\\d{4})-(\\d{2})-(\\d{2})', '(\\d)장', 'x*', '(ab)+', '[(+)]+', '\\(a+\\)+', '(a+)?', '(a+){1}', 'colou?r']) {
      expect(checkRegexSafety(p)).toEqual({ ok: true });
    }
  });

  it('poison pills return fast with a plain message; literal mode is unaffected', () => {
    const t0 = performance.now();
    expect(findMatches('a'.repeat(25) + '!', '(a+)+$', { regex: true })).toEqual({ ok: false, error: FIND_MESSAGES.UNSAFE_REGEX });
    expect(findMatches('word '.repeat(100) + '!', '(\\w+\\s?)+$', { regex: true })).toEqual({ ok: false, error: FIND_MESSAGES.UNSAFE_REGEX });
    expect(performance.now() - t0).toBeLessThan(200);
    const lit = findMatches('x(a+)+$y', '(a+)+$');
    expect(lit.ok && lit.matches.map((m) => m.start)).toEqual([1]);
    const ok = findMatches('1장 22장 '.repeat(5000), '\\d+장', { regex: true });
    expect(ok.ok && ok.matches.length).toBe(5000);
  });

  it('watchdog terminates a stuck worker after 1,200 ms and recreates it next time', async () => {
    vi.useFakeTimers();
    const made: { w: ProbeWorker; posted: unknown[]; terminated: boolean }[] = [];
    const make = (): ProbeWorker => {
      const rec = { posted: [] as unknown[], terminated: false, w: null as unknown as ProbeWorker };
      rec.w = { onmessage: null, postMessage: (m) => rec.posted.push(m), terminate: () => { rec.terminated = true; } };
      made.push(rec);
      return rec.w;
    };
    const probe = createRegexProbe(make);
    const stuck = probe.run('aaaa', 'a+', {});
    vi.advanceTimersByTime(WATCHDOG_MS - 1);
    expect(made[0]!.terminated).toBe(false);
    vi.advanceTimersByTime(1);
    await expect(stuck).resolves.toBe('timeout');
    expect(made[0]!.terminated).toBe(true);
    const next = probe.run('aaaa', 'a+', {});
    expect(made.length).toBe(2);
    const id = (made[1]!.posted[0] as { id: number }).id;
    made[1]!.w.onmessage!({ data: { id: id - 1, ok: true } }); // 늦은 옛 응답은 버림
    made[1]!.w.onmessage!({ data: { id, ok: true } });
    await expect(next).resolves.toBe('ok');
  });

  it('debounce runs once, flush runs now, cancel drops', () => {
    vi.useFakeTimers();
    let n = 0;
    const d = debounce(() => n++, 150);
    d.call(); d.call(); d.call();
    vi.advanceTimersByTime(149);
    expect(n).toBe(0);
    vi.advanceTimersByTime(1);
    expect(n).toBe(1);
    d.call(); d.flush();
    expect(n).toBe(2);
    d.call(); d.cancel(); vi.advanceTimersByTime(500);
    expect(n).toBe(2);
  });

  it('block() stops regex search for that query until the query changes', () => {
    const text = 'aaa';
    const ctl = createFindReplaceController({ getText: () => text, isLocked: () => false, applyEdit: () => true });
    ctl.block('a+', FIND_MESSAGES.TIMEOUT);
    ctl.setState({ query: 'a+', regex: true });
    expect(ctl.refresh()).toBe(FIND_MESSAGES.TIMEOUT);
    expect(ctl.next()).toBe(FIND_MESSAGES.TIMEOUT);
    ctl.setState({ query: 'a' });
    expect(ctl.counter()).toBe('1/3');
  });

  it('wiring: module worker + watchdog in app, debounce in panel, no unsafe sinks', () => {
    const app = readFileSync('src/ui/app.ts', 'utf8');
    expect(app).toContain("new Worker(new URL('./find-search.worker.ts', import.meta.url), { type: 'module' })");
    const fr = readFileSync('src/ui/find-replace.ts', 'utf8');
    expect(fr).toContain('debounce(syncNow, FIND_DEBOUNCE_MS)');
    expect(fr).toContain('ctl.block(query, FIND_MESSAGES.TIMEOUT)');
    for (const f of ['src/ui/regex-guard.ts', 'src/ui/find-search.worker.ts']) {
      const s = readFileSync(f, 'utf8');
      for (const bad of ['eval(', 'new Function', 'innerHTML', 'localStorage', 'fetch(']) expect(s).not.toContain(bad);
    }
    expect(readFileSync('src/ui/pro-modal.ts', 'utf8')).toContain('export const ENABLE_PRO_UI = false;');
  });
});
