import { describe, expect, it } from 'vitest';
import { createZoneController, ZONE_MESSAGES } from '../../src/ui/zone-panel';

// 1251 배선 C: 이동·복제·합치기·되돌리기가 글과 구역을 함께 바꾼다.
const TEXT = 'AAA\n\nBBBBB\n\nCC';
function setup(text = TEXT) {
  let n = 0;
  const ctl = createZoneController(undefined, () => `z${++n}`);
  for (const part of ['AAA', 'BBBBB', 'CC']) {
    const start = text.indexOf(part);
    ctl.add({ start, end: start + part.length }, text.length);
  }
  const shown = (t: string) => ctl.rows().map((z) => `${z.id}:${t.slice(z.range.start, z.range.end)}`);
  return { ctl, shown };
}

describe('1251 배선 C: 구역 작업', () => {
  it('1. 아래로·위로: 글이 옮겨지고 구역이 자기 글을 따라간다', () => {
    const { ctl, shown } = setup();
    ctl.setColumns('z1', 3);
    expect(ctl.move('z1', 'down', TEXT)).toBe(ZONE_MESSAGES.MOVED);
    const t = ctl.takeText() as string;
    expect(t).toBe('BBBBB\n\nAAA\n\nCC');
    expect(shown(t)).toEqual(['z2:BBBBB', 'z1:AAA', 'z3:CC']);
    expect(ctl.rows()[1].style).toEqual({ columns: 3 });
    expect(ctl.move('z1', 'up', t)).toBe(ZONE_MESSAGES.MOVED);
    expect(ctl.takeText()).toBe(TEXT);
    expect(ctl.move('z1', 'up', TEXT)).toBe(ZONE_MESSAGES.EDGE);
    expect(ctl.takeText()).toBeUndefined();
  });

  it('2. 복제: 글·설정이 한 벌 더 생기고 뒤 구역이 밀린다', () => {
    const { ctl, shown } = setup();
    ctl.setColumns('z2', 4);
    ctl.duplicate('z2', TEXT);
    const t = ctl.takeText() as string;
    expect(t).toBe('AAA\n\nBBBBB\n\nBBBBB\n\nCC');
    expect(shown(t)).toEqual(['z1:AAA', 'z2:BBBBB', 'z4:BBBBB', 'z3:CC']);
    expect(ctl.rows()[2].style).toEqual({ columns: 4 });
  });

  it('3. 합치기와 되돌리기·다시: 글과 구역이 함께 돌아온다', () => {
    const { ctl, shown } = setup();
    expect(ctl.mergeNext('z1')).toBe(ZONE_MESSAGES.MERGED);
    expect(shown(TEXT)).toEqual(['z1:AAA\n\nBBBBB', 'z3:CC']);
    expect(ctl.mergeNext('z3')).toBe(ZONE_MESSAGES.NO_NEXT);
    ctl.undo(TEXT);
    ctl.move('z2', 'down', TEXT);
    const moved = ctl.takeText() as string;
    ctl.undo(moved);
    expect(ctl.takeText()).toBe(TEXT);
    expect(shown(TEXT)).toEqual(['z1:AAA', 'z2:BBBBB', 'z3:CC']);
    ctl.redo(TEXT);
    expect(ctl.takeText()).toBe(moved);
    expect(shown(moved)).toEqual(['z1:AAA', 'z3:CC', 'z2:BBBBB']);
  });

  it('4. 옮긴 뒤 글을 고치면, 새 글을 지우는 되돌리기는 하지 않는다', () => {
    const { ctl } = setup();
    ctl.move('z1', 'down', TEXT);
    const t = ctl.takeText() as string;
    ctl.setColumns('z1', 2);
    ctl.applyEdit({ start: 0, end: 0 }, 1);
    ctl.undo(`X${t}`);
    expect(ctl.takeText()).toBeUndefined();
    expect(ctl.canUndo()).toBe(false);
  });

  it('5. 잠긴 구역은 옮기거나 합치지 않는다', () => {
    const { ctl } = setup();
    ctl.toggleLock('z2');
    expect(ctl.move('z1', 'down', TEXT)).toBe(ZONE_MESSAGES.LOCKED_OP);
    expect(ctl.mergeNext('z1')).toBe(ZONE_MESSAGES.LOCKED_OP);
    expect(ctl.takeText()).toBeUndefined();
  });

  it('6. MED-1218-2: 다른 문서를 열면 이전 문서의 구역을 되돌리기로 살릴 수 없다', () => {
    const { ctl } = setup();
    ctl.undo(TEXT);
    ctl.load(undefined);
    expect(ctl.canUndo()).toBe(false);
    expect(ctl.canRedo()).toBe(false);
    expect(ctl.undo('새 글')).toBe(ZONE_MESSAGES.UNDO_NONE);
    expect(ctl.rows()).toEqual([]);
  });

  it('7. 붙어 있는 구역을 옮겨도 줄이 합쳐지지 않는다', () => {
    const ctl = createZoneController(undefined, (() => { let i = 0; return () => `k${++i}`; })());
    ctl.add({ start: 0, end: 2 }, 6);
    ctl.add({ start: 2, end: 4 }, 6);
    ctl.move('k1', 'down', 'a\nb\nc\n');
    expect(ctl.takeText()).toBe('b\na\nc\n');
    const c2 = createZoneController(undefined, (() => { let i = 0; return () => `k${++i}`; })());
    c2.add({ start: 0, end: 2 }, 3);
    c2.add({ start: 2, end: 3 }, 3);
    c2.move('k1', 'down', 'a\nb');
    expect(c2.takeText()).toBe('b\na\n');
  });
});
