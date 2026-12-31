// 0092: 로컬 버전 히스토리 코어 (무료 100% · 로컬 전용 · 네트워크 0).
// 순수 함수 + 저장소 인터페이스만 둔다. IndexedDB 어댑터·UI·wipeAllLocalData 연동은 후속 패치에서 붙인다.
import type { PresetId } from './rpage-io';

export const MAX_SNAPSHOTS = 50;
export const MAX_HISTORY_BYTES = 8 * 1024 * 1024; // 초안 2 MB 상한 x 4

export interface Snapshot {
  id: string;
  createdAt: number;
  preset: PresetId;
  markdown: string;
  bytes: number;
  hash: string;
  label?: string;
}

export interface HistoryStorage {
  load(): Promise<Snapshot[]>;
  save(list: Snapshot[]): Promise<void>;
}

const enc = new TextEncoder();

/** FNV-1a 32bit. 중복 판정용이며 보안 용도가 아니다. */
export function contentHash(preset: string, markdown: string): string {
  let h = 0x811c9dc5;
  const bytes = enc.encode(`${preset}\u0000${markdown}`);
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function makeSnapshot(preset: PresetId, markdown: string, now: number, label?: string): Snapshot {
  const hash = contentHash(preset, markdown);
  const snap: Snapshot = {
    id: `${now.toString(36)}-${hash}`,
    createdAt: now,
    preset,
    markdown,
    bytes: enc.encode(markdown).byteLength,
    hash,
  };
  const trimmed = label?.trim();
  if (trimmed) snap.label = trimmed.slice(0, 80);
  return snap;
}

export type AddResult = { list: Snapshot[]; added: boolean; dropped: number };

/** 최신이 앞. 직전 스냅샷과 내용이 같으면 추가하지 않는다. 개수·총 바이트 상한을 넘으면 오래된 것부터 버린다. */
export function addSnapshot(list: readonly Snapshot[], snap: Snapshot): AddResult {
  if (list.length > 0 && list[0].hash === snap.hash && list[0].markdown === snap.markdown) {
    return { list: [...list], added: false, dropped: 0 };
  }
  if (snap.bytes > MAX_HISTORY_BYTES) return { list: [...list], added: false, dropped: 0 };
  const next = [snap, ...list];
  let total = next.reduce((s, x) => s + x.bytes, 0);
  let dropped = 0;
  while (next.length > MAX_SNAPSHOTS || total > MAX_HISTORY_BYTES) {
    const old = next.pop()!;
    total -= old.bytes;
    dropped++;
  }
  return { list: next, added: true, dropped };
}

export function findSnapshot(list: readonly Snapshot[], id: string): Snapshot | null {
  return list.find((s) => s.id === id) ?? null;
}

/** 복원은 현재 편집 상태를 덮어쓰기 전에 현재본을 먼저 스냅샷으로 남기는 순서를 강제한다. */
export function planRestore(
  list: readonly Snapshot[],
  id: string,
  current: { preset: PresetId; markdown: string },
  now: number,
): { list: Snapshot[]; restored: { preset: PresetId; markdown: string } } | null {
  const target = findSnapshot(list, id);
  if (!target) return null;
  const { list: withCurrent } = addSnapshot(list, makeSnapshot(current.preset, current.markdown, now, '복원 직전'));
  return { list: withCurrent, restored: { preset: target.preset, markdown: target.markdown } };
}

export function removeSnapshot(list: readonly Snapshot[], id: string): Snapshot[] {
  return list.filter((s) => s.id !== id);
}

export function lineDelta(a: string, b: string): { added: number; removed: number } {
  const count = (t: string) => {
    const m = new Map<string, number>();
    for (const line of t.split('\n')) m.set(line, (m.get(line) ?? 0) + 1);
    return m;
  };
  const ma = count(a);
  const mb = count(b);
  let added = 0;
  let removed = 0;
  for (const [k, v] of mb) added += Math.max(0, v - (ma.get(k) ?? 0));
  for (const [k, v] of ma) removed += Math.max(0, v - (mb.get(k) ?? 0));
  return { added, removed };
}

export function memoryHistoryStorage(initial: Snapshot[] = []): HistoryStorage {
  let data = initial.map((s) => ({ ...s }));
  return {
    load: async () => data.map((s) => ({ ...s })),
    save: async (list) => {
      data = list.map((s) => ({ ...s }));
    },
  };
}
