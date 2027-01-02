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
import { createDisclosure } from './disclosure';

export const AUTO_SNAPSHOT_INTERVAL_MS = 5 * 60 * 1000;

export const HISTORY_MESSAGES = {
  SAVED: '지금 상태를 기록했어요.',
  SAME: '바뀐 내용이 없어 기록하지 않았어요.',
  RESTORED: '선택한 기록으로 되돌렸어요. 직전 상태도 기록에 남겼어요.',
  REMOVED: '기록을 지웠어요.',
  RENAMED: '기록 이름을 바꿨어요.',
  UNNAMED: '기록 이름을 지웠어요.',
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
  /** 0166: 기록 1건에 이름을 붙이거나(앞뒤 공백 제거 · 80자) 빈 값이면 이름을 지운다. 내용·시각은 그대로. */
  rename(id: string, label: string): Promise<string>;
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
    async rename(id, label) {
      const i = list.findIndex((s) => s.id === id);
      if (i < 0) return HISTORY_MESSAGES.NOT_FOUND;
      const name = label.trim().slice(0, 80);
      const next: Snapshot = { ...list[i] };
      delete next.label;
      if (name) next.label = name;
      await commit(list.map((s, k) => (k === i ? next : s)));
      return name ? HISTORY_MESSAGES.RENAMED : HISTORY_MESSAGES.UNNAMED;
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

// 0097: 버전 기록 패널 DOM (무료 100% · 게이트 없음 · 네트워크 0). 접힌 <details> 1줄, 글자는 textContent만 쓴다.
export function historyRowText(row: HistoryRow, now: number): string {
  const mins = Math.max(0, Math.floor((now - row.createdAt) / 60_000));
  const hours = Math.floor(mins / 60);
  // 0130: 24시간부터는 'N일 전' (48시간 전 → 2일 전).
  const when = mins < 1 ? '방금' : mins < 60 ? `${mins}분 전` : hours < 24 ? `${hours}시간 전` : `${Math.floor(hours / 24)}일 전`;
  const name = row.label ? `${row.label} · ` : '';
  return `${name}${when} · +${row.added} -${row.removed}줄`;
}

export function createHistoryPanel(
  ctl: HistoryController,
  opts: { now(): number; confirmRemove?: () => boolean; onStatus(msg: string): void },
) {
  const { el, summary } = createDisclosure(document);
  el.className = 'rp-history';
  summary.textContent = '버전 기록';
  const statusLine = document.createElement('p');
  statusLine.className = 'rp-history-status';
  statusLine.setAttribute('aria-live', 'polite');
  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.textContent = '지금 기록';
  const list = document.createElement('ul');
  list.className = 'rp-history-list';
  el.append(summary, saveBtn, statusLine, list);

  const say = (msg: string) => {
    statusLine.textContent = msg;
    opts.onStatus(msg);
  };
  async function run(task: () => Promise<string>): Promise<void> {
    try {
      say(await task());
    } catch {
      say('버전 기록 작업 중 문제가 생겼어요. 다시 시도해 주세요.');
    }
    refresh();
  }
  function refresh(): void {
    if (!statusLine.textContent) statusLine.textContent = ctl.status();
    const now = opts.now();
    list.replaceChildren(
      ...ctl.rows().map((row) => {
        const li = document.createElement('li');
        const line = historyRowText(row, now); // 0134: 한 줄 글자를 행마다 1번만 만든다.
        const text = document.createElement('span');
        text.textContent = line;
        const back = document.createElement('button');
        back.type = 'button';
        back.textContent = '복원';
        back.setAttribute('aria-label', `${line} 복원`); // 0098
        back.addEventListener('click', () => void run(() => ctl.restore(row.id)));
        const del = document.createElement('button');
        del.type = 'button';
        del.textContent = '지우기';
        del.setAttribute('aria-label', `${line} 지우기`); // 0098
        del.addEventListener('click', () => {
          if (opts.confirmRemove && !opts.confirmRemove()) return;
          void run(() => ctl.remove(row.id));
        });
        // 0166: '이름' 버튼 → 행 글자 자리에 입력칸. Enter 저장 · Esc 취소 · 빈 값이면 이름 지움.
        const nameBtn = document.createElement('button');
        nameBtn.type = 'button';
        nameBtn.textContent = '이름';
        nameBtn.setAttribute('aria-label', `${line} 이름 붙이기`);
        nameBtn.addEventListener('click', () => {
          const input = document.createElement('input');
          input.type = 'text';
          input.className = 'rp-history-name';
          input.value = row.label ?? '';
          input.maxLength = 80;
          input.setAttribute('aria-label', '기록 이름 (비우면 이름 지움)');
          let done = false;
          const finish = (save: boolean) => {
            if (done) return;
            done = true;
            if (save) void run(() => ctl.rename(row.id, input.value));
            else refresh();
          };
          input.addEventListener('keydown', (e: KeyboardEvent) => {
            if (e.key === 'Enter') { e.preventDefault(); finish(true); }
            else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
          });
          input.addEventListener('blur', () => finish(true));
          li.replaceChildren(input, back, del, nameBtn);
          input.focus();
        });
        li.append(text, back, del, nameBtn);
        return li;
      }),
    );
  }
  saveBtn.addEventListener('click', () => void run(() => ctl.snapshot()));
  return { el, refresh };
}
