// 0096: 로컬 버전 히스토리 컨트롤러 (DOM 없음 · 무료 100% · 게이트 없음 · 네트워크 0). app.ts 배선은 후속 패치.
// 0092 코어 + 0095 저장소(HistoryStorage)를 묶는다. 저장 실패는 throw 없이 메시지로만 알린다.
import {
  addSnapshot,
  lineDelta,
  makeSnapshot,
  planRestore,
  removeSnapshot,
  type HistoryStorage,
  type Snapshot,
} from '../lib/version-history';
import type { PresetId } from '../lib/rpage-io';

export const AUTO_SNAPSHOT_INTERVAL_MS = 5 * 60 * 1000;

export const HISTORY_MESSAGES = {
  SAVED: '지금 상태를 기록했어요.',
  SAME: '바뀐 내용이 없어 기록하지 않았어요.',
  RESTORED: '선택한 기록으로 되돌렸어요. 직전 상태도 기록에 남겼어요.',
  REMOVED: '기록을 지웠어요.',
  NOT_FOUND: '이 기록을 찾을 수 없어요.',
  EMPTY: '아직 기록이 없어요.',
} as const;

export interface HistoryDeps {
  storage: HistoryStorage;
  now(): number;
  getCurrent(): { preset: PresetId; markdown: string };
  setCurrent(next: { preset: PresetId; markdown: string }): void;
}

export interface HistoryRow {
  id: string;
  createdAt: number;
  preset: PresetId;
  label?: string;
  bytes: number;
  added: number;
  removed: number;
}

export interface HistoryController {
  init(): Promise<void>;
  snapshot(label?: string): Promise<string>;
  autoSnapshot(): Promise<boolean>;
  restore(id: string): Promise<string>;
  remove(id: string): Promise<string>;
  rows(): HistoryRow[];
  status(): string;
}

export function createHistoryController(deps: HistoryDeps): HistoryController {
  let list: Snapshot[] = [];
  let lastAuto = 0;

  async function commit(next: Snapshot[]): Promise<void> {
    list = next;
    await deps.storage.save(list);
  }

  return {
    async init() {
      list = await deps.storage.load();
      lastAuto = list[0]?.createdAt ?? 0;
    },
    async snapshot(label) {
      const cur = deps.getCurrent();
      const r = addSnapshot(list, makeSnapshot(cur.preset, cur.markdown, deps.now(), label));
      if (!r.added) return HISTORY_MESSAGES.SAME;
      await commit(r.list);
      return HISTORY_MESSAGES.SAVED;
    },
    /** 초안 자동 저장 뒤 호출. 빈 글은 남기지 않고, 마지막 기록 뒤 5분이 지났을 때만 1건 남긴다. */
    async autoSnapshot() {
      const t = deps.now();
      const cur = deps.getCurrent();
      if (!cur.markdown.trim() || t - lastAuto < AUTO_SNAPSHOT_INTERVAL_MS) return false;
      const r = addSnapshot(list, makeSnapshot(cur.preset, cur.markdown, t));
      lastAuto = t;
      if (!r.added) return false;
      await commit(r.list);
      return true;
    },
    async restore(id) {
      const plan = planRestore(list, id, deps.getCurrent(), deps.now());
      if (!plan) return HISTORY_MESSAGES.NOT_FOUND;
      await commit(plan.list);
      deps.setCurrent(plan.restored);
      return HISTORY_MESSAGES.RESTORED;
    },
    async remove(id) {
      if (!list.some((s) => s.id === id)) return HISTORY_MESSAGES.NOT_FOUND;
      await commit(removeSnapshot(list, id));
      return HISTORY_MESSAGES.REMOVED;
    },
    rows() {
      const curText = deps.getCurrent().markdown;
      return list.map((s) => {
        const d = lineDelta(s.markdown, curText);
        const row: HistoryRow = { id: s.id, createdAt: s.createdAt, preset: s.preset, bytes: s.bytes, added: d.added, removed: d.removed };
        if (s.label) row.label = s.label;
        return row;
      });
    },
    status: () => (list.length === 0 ? HISTORY_MESSAGES.EMPTY : `기록 ${list.length}건`),
  };
}
