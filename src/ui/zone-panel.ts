// 0099 (875/879 RUNWAY · 925 §5-2): 자유 구역 Zone UI 컨트롤러 (DOM 없음 · 무료 100% · 게이트 없음 · 네트워크 0).
// - 0090 순수 코어(zones.ts)를 메모리 상태로 묶는다. .rpage 스키마·저장 배선 0, app.ts 배선은 후속 패치.
// - locked는 사용자가 건 구역 잠금(Pro 잠금 아님). 구역 없는 문서는 편집 차단 0.
import {
  addZone,
  isAiEditAllowed,
  isEditBlocked,
  mergeZones,
  rebaseZones,
  removeZone,
  setZoneAiEdit,
  setZoneLocked,
  setZoneStyle,
  zoneAt,
  type DocZones,
  type ZoneColumns,
  type ZoneDef,
  type ZoneKind,
} from '../lib/zones';
import { duplicateZoneText, moveZoneText, type ZoneTextResult } from '../lib/zone-text';
import type { TextRange } from '../lib/change-tracking';
import { createDisclosure } from './disclosure';

export const ZONE_MESSAGES = {
  ADDED: '선택한 부분을 구역으로 묶었어요.',
  NO_SELECTION: '구역으로 묶을 부분을 먼저 선택해 주세요.',
  OVERLAP: '이미 구역인 부분과 겹쳐요.',
  LIMIT: '구역은 더 만들 수 없어요.',
  INVALID: '이 선택으로는 구역을 만들 수 없어요.',
  REMOVED: '구역 표시를 풀었어요. 본문은 그대로예요.',
  LOCKED: '구역을 잠갔어요. 이 부분은 고쳐지지 않아요.',
  UNLOCKED: '구역 잠금을 풀었어요.',
  MISSING: '이 구역을 찾을 수 없어요.',
  BLOCKED: '잠긴 구역이라 고칠 수 없어요. 잠금을 풀면 고칠 수 있어요.',
  AI_ON: 'AI가 이 구역을 고칠 수 있게 허용했어요.',
  AI_OFF: 'AI 편집 허용을 껐어요.',
  AI_BLOCKED: 'AI 편집이 허용된 구역이 아니라 고칠 수 없어요.',
  CONFIRM_REMOVE_LOCKED: '잠긴 구역이에요. 구역 풀기를 한 번 더 누르면 구역 표시를 풀어요. 본문은 그대로예요.',
  EMPTY_HINT: "본문에서 묶을 부분을 선택한 뒤 '선택한 부분을 구역으로' 버튼을 누르세요.",
  UNDO_NONE: '되돌릴 구역 작업이 없어요.',
  REDO_NONE: '다시 실행할 구역 작업이 없어요.',
  UNDONE: '구역 작업을 되돌렸어요.',
  REDONE: '구역 작업을 다시 실행했어요.',
  COLUMNS: '이 구역의 단 수를 바꿨어요.',
  MOVED: '구역을 옮겼어요.',
  EDGE: '더 옮길 곳이 없어요.',
  DUPLICATED: '구역을 바로 아래에 복제했어요.',
  MERGED: '다음 구역과 합쳤어요.',
  NO_NEXT: '합칠 다음 구역이 없어요.',
  LOCKED_OP: '잠긴 구역이 있어 바꿀 수 없어요. 잠금을 먼저 풀어 주세요.',
} as const;

export interface ZoneController {
  doc(): DocZones | undefined;
  add(sel: TextRange, textLength: number, kind?: ZoneKind, label?: string): string;
  remove(id: string): string;
  toggleLock(id: string): string;
  /** F-15: 구역의 AI 편집 허용 켜고 끄기(기본 false). */
  toggleAiEdit(id: string): string;
  /** 편집 전 확인. 막히면 메시지, 아니면 null */
  guard(edit: TextRange): string | null;
  /** F-15: AI가 보내는 편집 전 확인. 허용 구역이 아니면 메시지, 허용이면 null */
  aiGuard(edit: TextRange): string | null;
  /** 편집 후 오프셋 재계산 */
  applyEdit(edit: TextRange, insertedLength: number): void;
  rows(): ZoneDef[];
  /** W3: 구역 구조 작업(add/remove/toggleLock/toggleAiEdit) 되돌리기/다시 실행. 본문 편집(applyEdit)은 별도. */
  undo(currentText?: string): string;
  redo(currentText?: string): string;
  canUndo(): boolean;
  canRedo(): boolean;
  /** 1251 배선 A: 문서를 통째로 바꿀 때. 이전 문서의 되돌리기 기록도 비운다(MED-1218-2). */
  load(next: DocZones | undefined): void;
  /** 커서 위치의 구역. 구역 끝에 놓인 커서도 그 구역으로 본다. */
  at(offset: number): ZoneDef | undefined;
  setColumns(id: string, columns: ZoneColumns | undefined): string;
  /** 이동·복제는 본문 글도 함께 바꾼다. 바뀐 글은 takeText()로 한 번 꺼내 화면에 넣는다. */
  move(id: string, dir: 'up' | 'down', text: string): string;
  duplicate(id: string, text: string): string;
  mergeNext(id: string): string;
  takeText(): string | undefined;
}

/** W3: 구역 구조 작업 되돌리기 한도. 무한 누적 방지(메모리). */
export const ZONE_UNDO_LIMIT = 50;

export function createZoneController(initial?: DocZones, newId: () => string = defaultId): ZoneController {
  let state = initial;
  // W3: 구역 구조 작업(add/remove/toggleLock/toggleAiEdit) 전용 undo/redo 스택. 본문 rebase(applyEdit)는 포함하지 않는다
  // (본문 되돌리기는 textarea 자체 undo가 담당 · 여기서는 구역 구조만).
  // 1251 배선 C: 글까지 바꾸는 작업(이동·복제)은 작업 전 본문도 함께 담는다.
  type Snap = { doc: DocZones | undefined; text?: string };
  let undoStack: Snap[] = [];
  let redoStack: Snap[] = [];
  let pendingText: string | undefined;
  const fail = (r: string): string =>
    r === 'overlap' ? ZONE_MESSAGES.OVERLAP : r === 'limit' ? ZONE_MESSAGES.LIMIT : r === 'missing' ? ZONE_MESSAGES.MISSING : r === 'locked' ? ZONE_MESSAGES.LOCKED_OP : r === 'edge' ? ZONE_MESSAGES.EDGE : ZONE_MESSAGES.INVALID;
  /** 구조 변경 1건 커밋: 변경 전 state를 undo 스택에 쌓고 redo 스택을 비운다(새 분기). */
  const commit = (prev: DocZones | undefined, next: DocZones | undefined, prevText?: string): void => {
    undoStack.push(prevText === undefined ? { doc: prev } : { doc: prev, text: prevText });
    if (undoStack.length > ZONE_UNDO_LIMIT) undoStack.shift();
    redoStack = [];
    state = next;
  };
  const commitText = (r: ZoneTextResult, prevText: string, done: string): string => {
    if (!r.ok) return fail(r.reason);
    commit(state, r.doc, prevText);
    pendingText = r.text;
    return done;
  };
  /** 본문을 고친 뒤에는 그 이전 글로 되돌리면 새로 쓴 글이 사라지므로, 글을 담은 기록부터 그 아래를 버린다. */
  const rebaseStack = (stack: Snap[], edit: TextRange, inserted: number): Snap[] => {
    let cut = stack.length;
    while (cut > 0 && stack[cut - 1].text === undefined) cut -= 1;
    return stack.slice(cut).map((s) => ({ doc: rebaseZones(s.doc, edit, inserted) }));
  };
  /** 기록 하나를 적용하고, 반대 방향 기록을 돌려준다. */
  const applySnap = (snap: Snap, currentText: string | undefined): Snap => {
    const back: Snap = snap.text === undefined ? { doc: state } : { doc: state, text: currentText };
    state = snap.doc;
    if (snap.text !== undefined) pendingText = snap.text;
    return back;
  };
  return {
    doc: () => state,
    add(sel, textLength, kind = 'block', label) {
      if (sel.end <= sel.start) return ZONE_MESSAGES.NO_SELECTION;
      const prev = state;
      const r = addZone(state, { id: newId(), kind, range: sel, label }, textLength);
      if (!r.ok) return fail(r.reason);
      commit(prev, r.doc);
      return ZONE_MESSAGES.ADDED;
    },
    remove(id) {
      const prev = state;
      const r = removeZone(state, id);
      if (!r.ok) return fail(r.reason);
      commit(prev, r.doc);
      return ZONE_MESSAGES.REMOVED;
    },
    toggleLock(id) {
      const z = state?.zones.find((x) => x.id === id);
      if (!z) return ZONE_MESSAGES.MISSING;
      const prev = state;
      const r = setZoneLocked(state, id, !z.locked);
      if (!r.ok) return fail(r.reason);
      commit(prev, r.doc);
      return z.locked ? ZONE_MESSAGES.UNLOCKED : ZONE_MESSAGES.LOCKED;
    },
    toggleAiEdit(id) {
      const z = state?.zones.find((x) => x.id === id);
      if (!z) return ZONE_MESSAGES.MISSING;
      const prev = state;
      const r = setZoneAiEdit(state, id, !z.aiEdit);
      if (!r.ok) return fail(r.reason);
      commit(prev, r.doc);
      return z.aiEdit ? ZONE_MESSAGES.AI_OFF : ZONE_MESSAGES.AI_ON;
    },
    guard: (edit) => (isEditBlocked(state, edit) ? ZONE_MESSAGES.BLOCKED : null),
    aiGuard: (edit) => (isAiEditAllowed(state, edit) ? null : ZONE_MESSAGES.AI_BLOCKED),
    applyEdit(edit, insertedLength) {
      // W3: 본문 편집에 따른 오프셋 재계산은 구조 작업이 아니므로 undo/redo 스택에 쌓지 않는다.
      // 쌓인 스택의 과거 스냅샷도 같은 규칙으로 재계산해 두어야 되돌린 뒤 다시 본문을 고쳐도 좌표가 어긋나지 않는다.
      undoStack = rebaseStack(undoStack, edit, insertedLength);
      redoStack = rebaseStack(redoStack, edit, insertedLength);
      state = rebaseZones(state, edit, insertedLength);
    },
    rows: () => state?.zones ?? [],
    undo(currentText) {
      const prev = undoStack.pop();
      if (!prev) return ZONE_MESSAGES.UNDO_NONE;
      redoStack.push(applySnap(prev, currentText));
      if (redoStack.length > ZONE_UNDO_LIMIT) redoStack.shift();
      return ZONE_MESSAGES.UNDONE;
    },
    redo(currentText) {
      const next = redoStack.pop();
      if (!next) return ZONE_MESSAGES.REDO_NONE;
      undoStack.push(applySnap(next, currentText));
      if (undoStack.length > ZONE_UNDO_LIMIT) undoStack.shift();
      return ZONE_MESSAGES.REDONE;
    },
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,
    load(next) {
      state = next;
      undoStack = [];
      redoStack = [];
      pendingText = undefined;
    },
    at: (offset) => zoneAt(state, offset) ?? state?.zones.find((z) => z.range.end === offset),
    setColumns(id, columns) {
      const z = state?.zones.find((x) => x.id === id);
      if (!z) return ZONE_MESSAGES.MISSING;
      const { columns: _drop, ...rest } = z.style ?? {};
      const r = setZoneStyle(state, id, columns === undefined ? rest : { ...rest, columns });
      if (!r.ok) return fail(r.reason);
      commit(state, r.doc);
      return ZONE_MESSAGES.COLUMNS;
    },
    move: (id, dir, text) => commitText(moveZoneText(state, text, id, dir), text, ZONE_MESSAGES.MOVED),
    duplicate: (id, text) => commitText(duplicateZoneText(state, text, id, newId()), text, ZONE_MESSAGES.DUPLICATED),
    mergeNext(id) {
      const zones = state?.zones ?? [];
      const i = zones.findIndex((x) => x.id === id);
      if (i < 0) return ZONE_MESSAGES.MISSING;
      const next = zones[i + 1];
      if (!next) return ZONE_MESSAGES.NO_NEXT;
      if (zones[i].locked || next.locked) return ZONE_MESSAGES.LOCKED_OP;
      const r = mergeZones(state, id, next.id);
      if (!r.ok) return fail(r.reason);
      commit(state, r.doc);
      return ZONE_MESSAGES.MERGED;
    },
    takeText() {
      const t = pendingText;
      pendingText = undefined;
      return t;
    },
  };
}

let seq = 0;
function defaultId(): string {
  seq += 1;
  return `z${Date.now().toString(36)}${seq.toString(36)}`;
}

// 0100: 자유 구역 패널 DOM (무료 100% · 게이트 없음 · 네트워크 0 · 미배선). 접힌 <details> 1줄, 글자는 textContent만 쓴다.
const KIND_NAMES: Record<ZoneKind, string> = { block: '블록', callout: '강조', aside: '곁글', box: '상자' };
// 0118: 잠긴 구역 풀기 확인을 기다리는 동안 Esc로 거둘 때 알림(본문·구역 그대로).
export const ZONE_REMOVE_CANCELLED = '구역 풀기를 그만뒀어요. 구역은 그대로예요.';

export function zoneRowText(z: ZoneDef): string {
  const name = z.label ? `${z.label} · ` : '';
  const cols = z.style?.columns ? ` · ${z.style.columns}단` : '';
  const lock = z.locked ? ' · 잠김' : '';
  const ai = !z.locked && z.aiEdit ? ' · AI 편집 허용' : '';
  return `${name}${KIND_NAMES[z.kind] ?? z.kind} · ${z.range.end - z.range.start}자${cols}${lock}${ai}`;
}

let hintSeq = 0; // 0119: 패널이 여러 개여도 설명 id가 겹치지 않게 한다.

export function createZonePanel(
  ctl: ZoneController,
  opts: { getSelection(): TextRange; textLength(): number; onStatus(msg: string): void; onChange?(): void; onGo?(z: ZoneDef): void },
) {
  const { el, summary } = createDisclosure(document);
  el.className = 'rp-zones';
  summary.textContent = '자유 구역';
  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.textContent = '선택한 부분을 구역으로';
  const status = document.createElement('p');
  status.className = 'rp-zones-status';
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-atomic', 'true'); // 0120: 상태줄이 바뀌면 문장 전체를 한 번에 읽는다.
  const list = document.createElement('ul');
  list.className = 'rp-zones-list';
  list.setAttribute('aria-label', '자유 구역 목록'); // 0106
  list.hidden = true; // 0121: 구역 0개면 빈 목록을 숨겨 화면낭독기가 '항목 0개 목록'을 읽지 않게 한다.
  // 0116: 구역이 0개일 때만 쓰는 법 1줄을 보인다(목록 뒤 · 기존 순서 유지 · 무료 · 게이트 0).
  const hint = document.createElement('p');
  hint.className = 'rp-zones-hint';
  // 0119: 구역이 0개일 때 추가 버튼이 쓰는 법 1줄을 설명으로 읽히게 한다(스크린리더 · 무료 · 게이트 0).
  hint.id = `rp-zones-hint-${++hintSeq}`;
  hint.textContent = ZONE_MESSAGES.EMPTY_HINT;
  addBtn.setAttribute('aria-describedby', hint.id); // 0119: 구역이 생기면 0116이 글자를 비워 설명도 비워진다.
  status.id = `rp-zones-status-${hintSeq}`; // 0122: 풀기 확인을 기다리는 버튼이 상태줄 안내를 설명으로 가리킨다.
  el.append(summary, addBtn, status, list, hint);

  // 0102 (LOW-931-1): 잠긴 구역의 구역 풀기는 패널 안에서 한 번 더 눌러 확인한다(대화상자 없음).
  let pendingRemove: string | null = null;
  const say = (msg: string, keepPending = false) => {
    if (!keepPending) pendingRemove = null;
    status.textContent = msg;
    opts.onStatus(msg);
    refresh();
    opts.onChange?.();
  };
  addBtn.addEventListener('click', () => say(ctl.add(opts.getSelection(), opts.textLength())));
  // 0124: 풀기 확인을 기다리는 채로 패널을 접으면 확인을 거둔다(다시 펼쳐 한 번 눌러 바로 풀리지 않게). 펼칠 때는 그대로.
  el.addEventListener('toggle', () => {
    if ((el as HTMLDetailsElement).open || pendingRemove === null) return;
    say(ZONE_REMOVE_CANCELLED);
  });
  // 0118: 한 번 더 눌러 풀기를 기다리는 중에 Esc를 누르면 확인을 거둔다. 기다리는 중이 아니면 키를 건드리지 않는다.
  el.addEventListener('keydown', (e: Event) => {
    if ((e as KeyboardEvent).key !== 'Escape' || pendingRemove === null) return;
    e.preventDefault();
    e.stopPropagation?.(); // 0123: 확인을 거둔 Esc가 앱 전역 Esc(도움말 닫기·토스트 숨김)로 번지지 않게 한다.
    say(ZONE_REMOVE_CANCELLED);
  });

  function refresh(): void {
    // 0106: 목록을 다시 그려도 누르던 버튼의 키보드 포커스를 잃지 않는다. 행이 사라지면 추가 버튼으로 옮긴다.
    const active = document.activeElement as HTMLElement | null | undefined;
    const focusKey = active && typeof list.contains === 'function' && list.contains(active) ? active.getAttribute('data-zone-key') : null;
    const rows = ctl.rows();
    // 0125: 기다리던 구역이 바깥에서 사라지면(파일 열기 등 resetZones) 확인을 거두고 남은 확인 안내도 지운다.
    if (pendingRemove !== null && !rows.some((z) => z.id === pendingRemove)) {
      pendingRemove = null;
      if (status.textContent === ZONE_MESSAGES.CONFIRM_REMOVE_LOCKED) status.textContent = '';
    }
    const items = rows.map((z) => {
      const li = document.createElement('li');
      const line = zoneRowText(z); // 0135: 행 글자는 한 번만 만들어 span과 두 버튼 이름에 같이 쓴다(표시 그대로).
      const text = document.createElement('span');
      text.textContent = line;
      const lockBtn = document.createElement('button');
      lockBtn.type = 'button';
      lockBtn.textContent = z.locked ? '잠금 풀기' : '잠그기';
      lockBtn.setAttribute('aria-label', `${line} ${lockBtn.textContent}`);
      lockBtn.setAttribute('aria-pressed', String(Boolean(z.locked))); // 0106
      lockBtn.setAttribute('data-zone-key', `${z.id}:lock`);
      lockBtn.addEventListener('click', () => say(ctl.toggleLock(z.id)));
      // F-15: 구역의 AI 편집 허용 토글. 잠긴 구역은 AI도 편집 불가(canAiEditZone)이므로 비활성화한다.
      const aiBtn = document.createElement('button');
      aiBtn.type = 'button';
      aiBtn.textContent = z.aiEdit ? 'AI 편집 끄기' : 'AI 편집 허용';
      aiBtn.setAttribute('aria-label', `${line} ${aiBtn.textContent}`);
      aiBtn.setAttribute('aria-pressed', String(Boolean(z.aiEdit) && !z.locked));
      aiBtn.setAttribute('data-zone-key', `${z.id}:ai`);
      aiBtn.disabled = Boolean(z.locked);
      aiBtn.addEventListener('click', () => say(ctl.toggleAiEdit(z.id)));
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      // 0109: 잠긴 구역의 풀기 확인을 기다리는 동안 버튼 글자로도 알린다(상태줄만 보지 않아도 된다).
      rmBtn.textContent = pendingRemove === z.id ? '한 번 더 눌러 풀기' : '구역 풀기';
      rmBtn.setAttribute('aria-label', `${line} ${rmBtn.textContent}`);
      rmBtn.setAttribute('data-zone-key', `${z.id}:rm`);
      if (pendingRemove === z.id) rmBtn.setAttribute('aria-describedby', status.id); // 0122
      rmBtn.addEventListener('click', () => {
        if (z.locked && pendingRemove !== z.id) {
          pendingRemove = z.id;
          say(ZONE_MESSAGES.CONFIRM_REMOVE_LOCKED, true);
          return;
        }
        say(ctl.remove(z.id));
      });
      li.append(text, lockBtn, rmBtn, aiBtn);
      if (opts.onGo) {
        // 1251 배선 C: 목록에서 그 구역으로 이동(키보드로도 닿게 버튼을 둔다).
        const goBtn = document.createElement('button');
        goBtn.type = 'button';
        goBtn.textContent = '이동';
        goBtn.setAttribute('aria-label', `${line} 본문에서 보기`);
        goBtn.setAttribute('data-zone-key', `${z.id}:go`);
        goBtn.addEventListener('click', () => opts.onGo?.(z));
        li.append(goBtn);
      }
      return li;
    });
    list.replaceChildren(...items);
    // 0108: 접힌 상태에서도 구역 수가 보이게 한다. 0개면 원래 이름 그대로.
    // 0126: 잠긴 구역이 있으면 접힌 제목에도 잠긴 수를 붙인다(본문이 왜 안 고쳐지는지 펼치지 않아도 보이게). 없으면 0108 그대로.
    const lockedCount = rows.filter((z) => z.locked).length; // 0128: 한 번 그릴 때 ctl.rows()는 한 번만 부른다(위에서 읽은 rows를 쓴다).
    const lockedPart = lockedCount > 0 ? ` · 잠김 ${lockedCount}개` : '';
    summary.textContent = items.length > 0 ? `자유 구역 · ${items.length}개${lockedPart}` : '자유 구역';
    hint.textContent = items.length > 0 ? '' : ZONE_MESSAGES.EMPTY_HINT; // 0116
    hint.hidden = items.length > 0;
    list.hidden = items.length === 0; // 0121
    if (focusKey) {
      const next = Array.from(list.querySelectorAll('button')).find((b) => b.getAttribute('data-zone-key') === focusKey);
      (next ?? addBtn).focus();
    }
  }

  return { el, refresh };
}
