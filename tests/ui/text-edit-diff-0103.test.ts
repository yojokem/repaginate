import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { diffTextEdit } from '../../src/ui/text-edit-diff';
import { createZoneController } from '../../src/ui/zone-panel';

describe('0103 diffTextEdit (pure, not wired)', () => {
  it('insert, delete, replace, repeated chars, no change', () => {
    expect(diffTextEdit('abc', 'abc')).toBeNull();
    expect(diffTextEdit('abc', 'aXbc')).toEqual({ edit: { start: 1, end: 1 }, insertedLength: 1 });
    expect(diffTextEdit('abcd', 'ad')).toEqual({ edit: { start: 1, end: 3 }, insertedLength: 0 });
    expect(diffTextEdit('hello world', 'hello there')).toEqual({ edit: { start: 6, end: 11 }, insertedLength: 5 });
    expect(diffTextEdit('aaa', 'aaaa')).toEqual({ edit: { start: 3, end: 3 }, insertedLength: 1 });
    expect(diffTextEdit('', '가나')).toEqual({ edit: { start: 0, end: 0 }, insertedLength: 2 });
    expect(diffTextEdit('가나', '')).toEqual({ edit: { start: 0, end: 2 }, insertedLength: 0 });
  });

  it('feeds zone rebase; source has no DOM, gate or network', () => {
    const c = createZoneController(undefined, () => 'z1');
    const prev = '0123456789abcdefghij';
    c.add({ start: 10, end: 15 }, prev.length);
    const d = diffTextEdit(prev, 'XYZ' + prev)!;
    c.applyEdit(d.edit, d.insertedLength);
    expect(c.rows()[0].range).toEqual({ start: 13, end: 18 });
    const src = readFileSync('src/ui/text-edit-diff.ts', 'utf8');
    for (const k of ['document.', 'fetch(', 'isPro', 'ENABLE_PRO_UI', 'localStorage', 'innerHTML']) expect(src).not.toContain(k);
  });
});
