import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { runPreflight, applyPreflightFix, fixMessage, type PreflightEdit, type PreflightIssue } from '../../src/ui/preflight';

function fixAll(text: string, id: string, locked: (r: { start: number; end: number }) => boolean = () => false) {
  const issue = runPreflight(text).find((i) => i.id === id) as PreflightIssue;
  let t = text;
  const r = applyPreflightFix(issue, locked, (e: PreflightEdit) => {
    t = t.slice(0, e.start) + e.insert + t.slice(e.end);
    return true;
  });
  return { t, r };
}

describe('0143 원고 점검(프리플라이트) + 원클릭 고치기 (free, no gate, no .rpage)', () => {
  it('clean text reports nothing', () => {
    expect(runPreflight('# 제목\n\n본문입니다.\n\n## 둘\n\n내용.')).toEqual([]);
  });

  it('collapses 4+ blank lines to one blank line, leaves 3 or fewer alone', () => {
    expect(runPreflight('가.\n\n\n\n나.').find((i) => i.id === 'blank-run')).toBeUndefined();
    const { t, r } = fixAll('가.\n\n \n\n\n나.', 'blank-run');
    expect(t).toBe('가.\n\n나.');
    expect(r).toEqual({ applied: 1, skipped: 0 });
  });

  it('strips trailing spaces but keeps a two-space hard break', () => {
    const { t, r } = fixAll('가. \n나.  \n다.\t\t\n라.', 'trailing-space');
    expect(t).toBe('가.\n나.  \n다.\n라.');
    expect(r.applied).toBe(2);
  });

  it('replaces odd spaces and removes zero-width chars', () => {
    const { t } = fixAll('가\u3000나\u00A0다\u200B라\uFEFF', 'odd-space');
    expect(t).toBe('가 나 다라');
  });

  it("adds the missing space after '#' and flags headings with no body", () => {
    const issues = runPreflight('#제목\n## 빈 절\n## 다음\n내용.\n# 끝');
    expect(fixAll('#제목\n내용.', 'heading-space').t).toBe('# 제목\n내용.');
    const empty = issues.find((i) => i.id === 'empty-section')!;
    expect(empty.count).toBe(2); // '## 빈 절' and the last '# 끝'
    expect(empty.fixable).toBe(false);
    expect(empty.edits).toEqual([]);
  });

  it('joins Korean lines broken mid-sentence, not lists, headings, blank lines or code', () => {
    const { t } = fixAll('이 문장은 중간에서\n끊겼습니다.\n\n- 목록\n항목', 'hard-wrap');
    expect(t).toBe('이 문장은 중간에서 끊겼습니다.\n\n- 목록\n항목');
    expect(runPreflight('```\n코드\n다음\n```').find((i) => i.id === 'hard-wrap')).toBeUndefined();
    expect(runPreflight('끝났다.\n다음').find((i) => i.id === 'hard-wrap')).toBeUndefined();
  });

  it('skips locked ranges and counts them', () => {
    const text = '가 \n나 \n다 ';
    const { t, r } = fixAll(text, 'trailing-space', (e) => e.start < 3);
    expect(t).toBe('가 \n나\n다');
    expect(r).toEqual({ applied: 2, skipped: 1 });
    expect(fixMessage(r)).toBe('2곳을 고쳤어요. 잠긴 구역 1곳은 건너뛰었어요.');
    expect(fixMessage({ applied: 0, skipped: 3 })).toBe('잠긴 구역이라 3곳 모두 건너뛰었어요.');
  });

  it('stays linear on pathological input (no nested quantifiers)', () => {
    const big = ('가나다 '.repeat(2000) + '\n').repeat(8);
    const t0 = Date.now();
    runPreflight(big);
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it('app.ts wires one panel after hf, guards with zones, free and safe', () => {
    const app = readFileSync('src/ui/app.ts', 'utf8');
    expect(app.match(/createPreflightPanel\(/g)?.length).toBe(1);
    expect(app).toContain('editorCol.append(preflightPanel.el); // 0143');
    expect(app.indexOf('editorCol.append(preflightPanel.el); // 0143')).toBeGreaterThan(app.indexOf('editorCol.append(hfPanel.el); // 0112'));
    const block = app.slice(app.indexOf('// 0143: 원고 점검'), app.indexOf('editorCol.append(preflightPanel.el)'));
    expect(block).toContain('isLocked: (r) => zoneCtl.guard(r) !== null');
    expect(block).toContain('if (zoneCtl.guard(r)) return false;');
    expect(block).not.toMatch(/isPro|gate\.|fetch\(|localStorage|innerHTML|saveDraft/);
    const src = readFileSync('src/ui/preflight.ts', 'utf8');
    expect(src).not.toMatch(/innerHTML|fetch\(|localStorage|isPro|ENABLE_PRO_UI/);
    expect(readFileSync('src/ui/pro-modal.ts', 'utf8')).toContain('ENABLE_PRO_UI = false');
  });
});
