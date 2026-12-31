import { describe, it, expect } from 'vitest';
import {
  MAX_SNAPSHOTS,
  MAX_HISTORY_BYTES,
  contentHash,
  makeSnapshot,
  addSnapshot,
  planRestore,
  removeSnapshot,
  lineDelta,
  memoryHistoryStorage,
  type Snapshot,
} from '../../src/lib/version-history';

describe('0092 version-history core', () => {
  it('hash는 결정적이고 preset을 반영한다', () => {
    expect(contentHash('2col', 'a')).toBe(contentHash('2col', 'a'));
    expect(contentHash('2col', 'a')).not.toBe(contentHash('report', 'a'));
    expect(contentHash('2col', 'a')).toMatch(/^[0-9a-f]{8}$/);
  });

  it('makeSnapshot은 UTF-8 바이트와 라벨 80자 컷을 기록한다', () => {
    const s = makeSnapshot('2col', '가나', 1000, '  x'.padEnd(200, 'y'));
    expect(s.bytes).toBe(6);
    expect(s.label!.length).toBe(80);
    expect(makeSnapshot('2col', 'a', 1, '   ').label).toBeUndefined();
  });

  it('직전과 같은 내용은 추가하지 않는다', () => {
    const a = makeSnapshot('2col', 'a', 1);
    const r1 = addSnapshot([], a);
    expect(r1.added).toBe(true);
    const r2 = addSnapshot(r1.list, makeSnapshot('2col', 'a', 2));
    expect(r2.added).toBe(false);
    expect(r2.list).toHaveLength(1);
  });

  it('개수 상한을 넘으면 오래된 것부터 버린다', () => {
    let list: Snapshot[] = [];
    for (let i = 0; i < MAX_SNAPSHOTS + 3; i++) list = addSnapshot(list, makeSnapshot('2col', `v${i}`, i)).list;
    expect(list).toHaveLength(MAX_SNAPSHOTS);
    expect(list[0].markdown).toBe(`v${MAX_SNAPSHOTS + 2}`);
    expect(list.at(-1)!.markdown).toBe('v3');
  });

  it('총 바이트 상한을 지키고 단일 초과본은 거절한다', () => {
    const big = 'a'.repeat(3 * 1024 * 1024);
    let list: Snapshot[] = [];
    for (let i = 0; i < 4; i++) list = addSnapshot(list, makeSnapshot('2col', big + i, i)).list;
    expect(list.reduce((s, x) => s + x.bytes, 0)).toBeLessThanOrEqual(MAX_HISTORY_BYTES);
    expect(list).toHaveLength(2);
    const huge = makeSnapshot('2col', 'a'.repeat(MAX_HISTORY_BYTES + 1), 9);
    expect(addSnapshot(list, huge).added).toBe(false);
  });

  it('복원은 현재본을 먼저 남기고 대상을 돌려준다', () => {
    const old = makeSnapshot('2col', 'old', 1);
    const plan = planRestore([old], old.id, { preset: '2col', markdown: 'now' }, 5)!;
    expect(plan.restored).toEqual({ preset: '2col', markdown: 'old' });
    expect(plan.list[0].markdown).toBe('now');
    expect(plan.list[0].label).toBe('복원 직전');
    expect(planRestore([old], 'nope', { preset: '2col', markdown: 'x' }, 6)).toBeNull();
  });

  it('remove와 lineDelta', () => {
    const a = makeSnapshot('2col', 'a', 1);
    expect(removeSnapshot([a], a.id)).toEqual([]);
    expect(lineDelta('x\ny', 'x\nz\nw')).toEqual({ added: 2, removed: 1 });
  });

  it('memory storage는 복사본으로 왕복한다', async () => {
    const st = memoryHistoryStorage();
    const a = makeSnapshot('2col', 'a', 1);
    await st.save([a]);
    const got = await st.load();
    got[0].markdown = 'mut';
    expect((await st.load())[0].markdown).toBe('a');
  });
});
