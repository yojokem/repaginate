import { describe, it, expect } from 'vitest';
import { createZoneController, ZONE_MESSAGES, ZONE_UNDO_LIMIT } from '../../src/ui/zone-panel';
import { MAX_ZONES } from '../../src/lib/zones';

const ids = () => { let i = 0; return () => `t${++i}`; };

describe('1197 W3: 구역 구조 작업 undo/redo 통합', () => {
  it('구역 없을 때 undo/redo는 NONE, canUndo/canRedo는 false', () => {
    const c = createZoneController(undefined, ids());
    expect(c.canUndo()).toBe(false);
    expect(c.canRedo()).toBe(false);
    expect(c.undo()).toBe(ZONE_MESSAGES.UNDO_NONE);
    expect(c.redo()).toBe(ZONE_MESSAGES.REDO_NONE);
  });

  it('add를 되돌리면 구역이 사라지고, 다시 실행하면 같은 구역이 되돌아온다', () => {
    const c = createZoneController(undefined, ids());
    c.add({ start: 10, end: 20 }, 100);
    expect(c.rows().length).toBe(1);
    expect(c.canUndo()).toBe(true);
    expect(c.undo()).toBe(ZONE_MESSAGES.UNDONE);
    expect(c.rows().length).toBe(0);
    expect(c.canRedo()).toBe(true);
    expect(c.redo()).toBe(ZONE_MESSAGES.REDONE);
    expect(c.rows().length).toBe(1);
    expect(c.rows()[0].id).toBe('t1');
  });

  it('toggleLock/toggleAiEdit도 되돌리기 대상이다', () => {
    const c = createZoneController(undefined, ids());
    c.add({ start: 10, end: 20 }, 100);
    c.toggleLock('t1');
    expect(c.rows()[0].locked).toBe(true);
    c.undo(); // locked 토글 원복
    expect(c.rows()[0].locked).toBeUndefined();
    c.undo(); // add 원복
    expect(c.rows().length).toBe(0);
  });

  it('새 작업을 하면 redo 스택이 비워진다(새 분기)', () => {
    const c = createZoneController(undefined, ids());
    c.add({ start: 10, end: 20 }, 100);
    c.undo();
    expect(c.canRedo()).toBe(true);
    c.add({ start: 30, end: 40 }, 100);
    expect(c.canRedo()).toBe(false);
    expect(c.redo()).toBe(ZONE_MESSAGES.REDO_NONE);
  });

  it('실패한 작업(overlap 등)은 undo 스택에 쌓이지 않는다', () => {
    const c = createZoneController(undefined, ids());
    c.add({ start: 10, end: 20 }, 100);
    const depthAfterFirst = c.canUndo();
    c.add({ start: 15, end: 25 }, 100); // overlap, 실패
    expect(c.canUndo()).toBe(depthAfterFirst); // 스택 깊이 변화 없음(여기선 true 그대로)
    c.undo();
    expect(c.rows().length).toBe(0); // 실패한 두 번째 add가 쌓였다면 여기서 구역이 남아있을 것
  });

  it('applyEdit(본문 편집)는 undo/redo 스택에 쌓인 과거 스냅샷의 좌표도 같이 보정한다', () => {
    const c = createZoneController(undefined, ids());
    c.add({ start: 10, end: 20 }, 100);
    c.applyEdit({ start: 0, end: 0 }, 5); // 맨 앞에 5글자 삽입
    expect(c.rows()[0].range).toEqual({ start: 15, end: 25 });
    c.undo(); // add 취소 -> 구역 0개
    expect(c.rows().length).toBe(0);
    c.redo(); // 되돌린 걸 다시 실행 -> 보정된 좌표로 돌아와야 함(5글자 삽입 반영)
    expect(c.rows()[0].range).toEqual({ start: 15, end: 25 });
  });

  it('undo 스택은 ZONE_UNDO_LIMIT을 넘지 않는다(메모리 상한) — toggleLock 반복으로 구역 수 제한(32개)과 무관하게 검증', () => {
    const c = createZoneController(undefined, ids());
    c.add({ start: 10, end: 20 }, 10000); // 구역 1개로 고정, lock 토글만 반복(구역 상한 32와 무관)
    for (let i = 0; i < ZONE_UNDO_LIMIT + 10; i++) {
      c.toggleLock('t1');
    }
    let count = 0;
    while (c.canUndo()) {
      c.undo();
      count += 1;
      if (count > ZONE_UNDO_LIMIT + 20) break; // 안전망
    }
    expect(count).toBe(ZONE_UNDO_LIMIT);
  });
});

describe('1197 W3: 대용량(20개 이상, 상한 32개) 구역 성능·정합 점검', () => {
  it(`구역 ${MAX_ZONES}개(상한)까지 채우고, undo/redo·본문 편집 재계산이 허용 시간 안에 정합하게 끝난다`, () => {
    const c = createZoneController(undefined, ids());
    const start = performance.now();
    for (let i = 0; i < MAX_ZONES; i++) {
      const r = c.add({ start: i * 3, end: i * 3 + 2 }, 10000);
      expect(r).toBe(ZONE_MESSAGES.ADDED);
    }
    expect(c.rows().length).toBe(MAX_ZONES);
    expect(c.add({ start: 9000, end: 9001 }, 10000)).toBe(ZONE_MESSAGES.LIMIT);
    for (let i = 0; i < 50; i++) c.applyEdit({ start: 0, end: 0 }, 1);
    expect(c.rows().length).toBe(MAX_ZONES);
    expect(c.rows()[0].range.start).toBe(50);
    for (let i = 0; i < MAX_ZONES; i++) c.undo();
    expect(c.rows().length).toBe(0);
    for (let i = 0; i < MAX_ZONES; i++) c.redo();
    expect(c.rows().length).toBe(MAX_ZONES);
    const elapsedMs = performance.now() - start;
    expect(elapsedMs).toBeLessThan(100);
  });
});
