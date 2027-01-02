import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { lineMoveEdit, lineMoveFromKey } from '../../src/ui/line-move';
import { SHORTCUT_ROWS, type FormatEdit } from '../../src/ui/format';

const apply = (v: string, ed: FormatEdit | null) => (ed ? v.slice(0, ed.start) + ed.insert + v.slice(ed.end) : v);

describe('0163 줄 위아래로 옮기기', () => {
  it('커서 줄을 위로·아래로 옮기고 커서가 따라간다', () => {
    const v = 'a\nbb\nccc';
    const up = lineMoveEdit('up', v, 3, 3);
    expect(apply(v, up)).toBe('bb\na\nccc');
    expect(up && [up.selStart, up.selEnd]).toEqual([1, 1]);
    const down = lineMoveEdit('down', v, 3, 3);
    expect(apply(v, down)).toBe('a\nccc\nbb');
    expect(down && down.selStart).toBe(7);
  });
  it('선택이 걸친 줄 전체를 함께 옮기고, 다음 줄 맨 앞에서 끝난 선택은 그 줄을 뺀다', () => {
    const v = '1\n2\n3\n4';
    expect(apply(v, lineMoveEdit('down', v, 2, 5))).toBe('1\n4\n2\n3');
    expect(apply(v, lineMoveEdit('up', v, 2, 4))).toBe('2\n1\n3\n4');
  });
  it('맨 윗줄 위로·맨 아랫줄 아래로는 null(원고 그대로)', () => {
    expect(lineMoveEdit('up', 'a\nb', 0, 0)).toBeNull();
    expect(lineMoveEdit('down', 'a\nb', 3, 3)).toBeNull();
  });
  it('Alt+↑/↓만, Ctrl·Meta·Shift 조합은 제외', () => {
    const k = (key: string, o: Partial<{ altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }> = {}) =>
      lineMoveFromKey({ key, altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, ...o });
    expect(k('ArrowUp')).toBe('up');
    expect(k('ArrowDown')).toBe('down');
    expect(k('ArrowUp', { altKey: false })).toBeNull();
    expect(k('ArrowUp', { ctrlKey: true })).toBeNull();
    expect(k('ArrowDown', { shiftKey: true })).toBeNull();
    expect(k('ArrowLeft')).toBeNull();
  });
  it('도움말 표·app.ts 편집 영역 바인딩', () => {
    expect(SHORTCUT_ROWS.some(([k]) => k === 'Alt + ↑ / ↓')).toBe(true);
    const src = readFileSync('src/ui/app.ts', 'utf8');
    expect(src).toMatch(/e\.target === textarea \? lineMoveFromKey\(e\) : null/);
  });
});
