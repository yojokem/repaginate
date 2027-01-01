// 0145-2 (1066 §6-1 ②): ㉠ 0142 잠금 선검사 단언 ㉡ TOO_BIG 혼합 안내 ㉢ 파서 동적 키 맵 확인.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createFindReplaceController, FIND_MESSAGES } from '../../src/ui/find-replace';
import { MERGE_MESSAGES, mergeReportMessage } from '../../src/ui/merge-panel';
import { decodeStrictXmlEntities } from '../../src/lib/doc-import/xml-guard';

describe('0145-2 ㉠ find/replace lock pre-check (applyEdit always true)', () => {
  function permissive(initial: string, locked: { start: number; end: number }[]) {
    let text = initial;
    let applied = 0;
    const ctl = createFindReplaceController({
      getText: () => text,
      isLocked: (r) => locked.some((z) => r.start < z.end && r.end > z.start),
      // applyEdit는 잠금을 보지 않는다: 잠긴 구역을 지키는 것은 isLocked 선검사뿐이다.
      applyEdit: (r, insert) => {
        applied++;
        text = text.slice(0, r.start) + insert + text.slice(r.end);
        return true;
      },
    });
    return { ctl, get text() { return text; }, get applied() { return applied; } };
  }

  it('replaceOne on a locked match never calls applyEdit', () => {
    const h = permissive('cat dog', [{ start: 0, end: 3 }]);
    h.ctl.setState({ query: 'cat', replacement: 'X' });
    expect(h.ctl.replaceOne()).toBe(FIND_MESSAGES.LOCKED);
    expect(h.applied).toBe(0);
    expect(h.text).toBe('cat dog');
  });

  it('replaceAll skips locked matches before applyEdit', () => {
    const h = permissive('cat cat cat', [{ start: 4, end: 7 }]);
    h.ctl.setState({ query: 'cat', replacement: 'X' });
    h.ctl.replaceAll();
    expect(h.applied).toBe(2);
    expect(h.text).toBe('X cat X');
  });
});

describe('0145-2 ㉡ merge TOO_BIG mixed message', () => {
  it('keeps the added-count message and appends TOO_BIG', () => {
    const added = MERGE_MESSAGES.ADDED(2);
    expect(mergeReportMessage(added, 1)).toBe(`${added} ${MERGE_MESSAGES.TOO_BIG(1)}`);
    expect(mergeReportMessage('', 3)).toBe(MERGE_MESSAGES.TOO_BIG(3));
    expect(mergeReportMessage(added, 0)).toBe(added);
  });

  it('merge-panel wires the combined message', () => {
    const src = readFileSync('src/ui/merge-panel.ts', 'utf8');
    expect(src).toContain('report(mergeReportMessage(msg, tooBig))');
  });
});

describe('0145-2 ㉢ dynamic key maps', () => {
  it('entity names from Object.prototype are rejected, predefined still decode', () => {
    for (const n of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf']) {
      expect(() => decodeStrictXmlEntities(`a&${n};b`)).toThrow();
    }
    expect(decodeStrictXmlEntities('&amp;&lt;&gt;&quot;&apos;')).toBe('&<>"\'');
  });

  it('pptx/hwpx/hwp5 parsers read attrs only by literal keys', () => {
    for (const f of ['pptx-parser', 'hwpx-parser', 'hwp5-adapter', 'hwp5-bodytext']) {
      const src = readFileSync(`src/lib/doc-import/${f}.ts`, 'utf8');
      expect(src.match(/attrs\[(?!'[^']+'\])/g) ?? []).toEqual([]);
      expect(src).not.toMatch(/:\s*Record<string,[^>]+>\s*=\s*\{/);
    }
  });
});
