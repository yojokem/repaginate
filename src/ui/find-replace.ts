// 0142: 찾기·바꾸기(1043 P0-3). 정규식 · 대소문자 · 선택 영역만 · N/M 표시 · 잠긴 구역 건너뛰기 · 1스텝 되돌리기.
// 무료 100% · 게이트 없음 · .rpage 저장 0 · textContent만 사용.
import { checkRegexSafety, createRegexProbe, debounce, type ProbeWorker } from './regex-guard'; // 0144
export const FIND_MESSAGES = {
  EMPTY_QUERY: '찾을 말을 적어 주세요.',
  NONE: '찾는 말이 없어요.',
  BAD_REGEX: '정규식을 읽을 수 없어요. 식을 확인해 주세요.',
  LOCKED: '잠긴 구역 안이라 바꾸지 않았어요.',
  STALE: '본문이 바뀌어 되돌릴 수 없어요.',
  NO_UNDO: '되돌릴 바꾸기가 없어요.',
  UNDONE: '바꾸기를 되돌렸어요.',
  TOO_MANY: '찾은 곳이 너무 많아 앞 5,000곳만 다뤄요.',
  UNSAFE_REGEX: '정규식이 너무 복잡해 멈출 수 있어요. 반복 안의 반복을 줄여 주세요.', // 0144
  TOO_LONG_REGEX: '정규식이 너무 길어요. 200자 안으로 줄여 주세요.', // 0144
  TIMEOUT: '정규식이 너무 복잡해서 멈췄어요. 식을 단순하게 바꿔 주세요.', // 0144
  SEARCHING: '찾는 중이에요.', // 0144
} as const;

export const MAX_MATCHES = 5000;

export interface FindOptions {
  regex?: boolean;
  caseSensitive?: boolean;
  /** 0165: 앞뒤가 글자·숫자·_ 가 아닌 곳만(한글 포함). */
  wholeWord?: boolean;
  /** 이 구간 안에 완전히 든 곳만 찾는다. */
  scope?: { start: number; end: number } | null;
}

export interface FindMatch {
  start: number;
  end: number;
  /** 정규식 캡처(0 = 전체). 리터럴이면 [전체]. */
  groups: (string | undefined)[];
  named?: Record<string, string | undefined>;
}

export type FindResult = { ok: true; matches: FindMatch[]; capped: boolean } | { ok: false; error: string };

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function findMatches(text: string, query: string, opts: FindOptions = {}): FindResult {
  if (query === '') return { ok: false, error: FIND_MESSAGES.EMPTY_QUERY };
  if (opts.regex) {
    // 0144: 실행 전에 식 모양으로 거부(탭 멈춤 0).
    const safe = checkRegexSafety(query);
    if (!safe.ok) return { ok: false, error: safe.reason === 'too-long' ? FIND_MESSAGES.TOO_LONG_REGEX : FIND_MESSAGES.UNSAFE_REGEX };
  }
  let re: RegExp;
  try {
    const body = opts.regex ? query : escapeRegex(query);
    // 0165: 단어 단위는 앞뒤 둘러보기만 더한다(반복 추가 0).
    const src = opts.wholeWord ? `(?<![\\p{L}\\p{N}_])(?:${body})(?![\\p{L}\\p{N}_])` : body;
    re = new RegExp(src, opts.caseSensitive ? 'gmu' : 'gimu');
  } catch {
    return { ok: false, error: FIND_MESSAGES.BAD_REGEX };
  }
  const lo = opts.scope ? Math.max(0, opts.scope.start) : 0;
  const hi = opts.scope ? Math.min(text.length, opts.scope.end) : text.length;
  const matches: FindMatch[] = [];
  let capped = false;
  re.lastIndex = lo;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m[0].length === 0) {
      re.lastIndex = m.index + 1; // 빈 일치는 건너뛴다(무한 반복 0)
      if (re.lastIndex > hi) break;
      continue;
    }
    const end = m.index + m[0].length;
    if (end > hi) break;
    if (matches.length >= MAX_MATCHES) {
      capped = true;
      break;
    }
    matches.push({ start: m.index, end, groups: Array.from(m), named: m.groups ? { ...m.groups } : undefined });
  }
  return { ok: true, matches, capped };
}

/** 정규식 바꿀 말: $& · $1~$99 · $<이름> · $$. 리터럴이면 그대로. */
export function expandReplacement(template: string, m: FindMatch, regex: boolean): string {
  if (!regex) return template;
  return template.replace(/\$(\$|&|<([^>]*)>|(\d{1,2}))/g, (all, tok: string, name?: string, num?: string) => {
    if (tok === '$') return '$';
    if (tok === '&') return m.groups[0] ?? '';
    if (name !== undefined) return m.named && name in m.named ? (m.named[name] ?? '') : all;
    if (num !== undefined) {
      const two = Number(num);
      if (two > 0 && two < m.groups.length) return m.groups[two] ?? '';
      const one = Number(num[0]);
      if (num.length === 2 && one > 0 && one < m.groups.length) return (m.groups[one] ?? '') + num[1];
      return all;
    }
    return all;
  });
}

export interface FindReplaceDeps {
  getText(): string;
  /** 본문 한 구간을 바꾼다. 잠긴 구역 등으로 거부하면 false. */
  applyEdit(range: { start: number; end: number }, insert: string): boolean;
  /** 이 구간이 잠긴 구역에 걸리는지. */
  isLocked(range: { start: number; end: number }): boolean;
  select?(range: { start: number; end: number }): void;
  /** 바꾸기 한 묶음이 끝난 뒤(컴파일 등). */
  done?(): void;
}

export interface FindState {
  query: string;
  replacement: string;
  regex: boolean;
  caseSensitive: boolean;
  /** 0165 */
  wholeWord?: boolean;
  scope: { start: number; end: number } | null;
}

interface AppliedEdit {
  start: number;
  oldText: string;
  newText: string;
}

export interface FindReplaceController {
  setState(next: Partial<FindState>): void;
  state(): FindState;
  /** 다시 찾고 상태 문구를 돌려준다. */
  refresh(): string;
  next(): string;
  prev(): string;
  replaceOne(): string;
  replaceAll(): string;
  undo(): string;
  canUndo(): boolean;
  /** "3/12" 꼴. 없으면 "0/0". */
  counter(): string;
  matches(): FindMatch[];
  /** 0144: 워커 워치독이 멈춘 식. 찾을 말이 바뀌기 전까지 정규식 검색을 하지 않고 msg를 보인다. */
  block(query: string, msg: string): void;
}

export function createFindReplaceController(deps: FindReplaceDeps): FindReplaceController {
  let st: FindState = { query: '', replacement: '', regex: false, caseSensitive: false, scope: null };
  let list: FindMatch[] = [];
  let capped = false;
  let error: string | null = null;
  let cur = -1;
  let undoStack: { edits: AppliedEdit[]; after: string } | null = null;
  let blocked: { query: string; msg: string } | null = null; // 0144

  const search = (): void => {
    if (blocked && st.regex && st.query === blocked.query) {
      list = [];
      capped = false;
      error = blocked.msg;
      cur = -1;
      return;
    }
    const r = findMatches(deps.getText(), st.query, { regex: st.regex, caseSensitive: st.caseSensitive, wholeWord: !!st.wholeWord, scope: st.scope });
    if (!r.ok) {
      list = [];
      capped = false;
      error = r.error;
      cur = -1;
      return;
    }
    error = null;
    list = r.matches;
    capped = r.capped;
    if (cur >= list.length) cur = list.length - 1;
    if (cur < 0 && list.length > 0) cur = 0;
  };
  const counter = (): string => (list.length === 0 ? '0/0' : `${cur + 1}/${list.length}`);
  const status = (): string => {
    if (error) return error;
    if (list.length === 0) return FIND_MESSAGES.NONE;
    return capped ? `${counter()} · ${FIND_MESSAGES.TOO_MANY}` : counter();
  };
  const show = (): void => {
    const m = list[cur];
    if (m && deps.select) deps.select({ start: m.start, end: m.end });
  };
  const shiftScope = (at: number, delta: number): void => {
    if (!st.scope) return;
    if (at < st.scope.start) st.scope = { start: st.scope.start + delta, end: st.scope.end + delta };
    else if (at <= st.scope.end) st.scope = { start: st.scope.start, end: Math.max(st.scope.start, st.scope.end + delta) };
  };

  return {
    setState(next) {
      st = { ...st, ...next };
      cur = -1;
      search();
    },
    state: () => ({ ...st }),
    refresh() {
      search();
      return status();
    },
    next() {
      search();
      if (list.length === 0) return status();
      cur = (cur + 1) % list.length;
      show();
      return status();
    },
    prev() {
      search();
      if (list.length === 0) return status();
      cur = (cur - 1 + list.length) % list.length;
      show();
      return status();
    },
    replaceOne() {
      search();
      const m = list[cur];
      if (!m) return status();
      if (deps.isLocked(m)) return FIND_MESSAGES.LOCKED;
      const oldText = deps.getText().slice(m.start, m.end);
      const insert = expandReplacement(st.replacement, m, st.regex);
      if (!deps.applyEdit({ start: m.start, end: m.end }, insert)) return FIND_MESSAGES.LOCKED;
      shiftScope(m.start, insert.length - oldText.length);
      undoStack = { edits: [{ start: m.start, oldText, newText: insert }], after: deps.getText() };
      deps.done?.();
      search();
      const done = '1곳을 바꿨어요.';
      if (list.length > 0) {
        // 바꾼 자리 다음 일치로 이동
        const at = m.start + insert.length;
        const i = list.findIndex((x) => x.start >= at);
        cur = i < 0 ? 0 : i;
        show();
      }
      return `${done} ${status()}`;
    },
    replaceAll() {
      search();
      if (list.length === 0) return status();
      const edits: AppliedEdit[] = [];
      let skipped = 0;
      const text0 = deps.getText();
      // 뒤에서 앞으로 바꾸면 앞쪽 좌표가 그대로다.
      for (let i = list.length - 1; i >= 0; i--) {
        const m = list[i]!;
        if (deps.isLocked(m)) {
          skipped++;
          continue;
        }
        const oldText = text0.slice(m.start, m.end);
        const insert = expandReplacement(st.replacement, m, st.regex);
        if (!deps.applyEdit({ start: m.start, end: m.end }, insert)) {
          skipped++;
          continue;
        }
        shiftScope(m.start, insert.length - oldText.length);
        edits.push({ start: m.start, oldText, newText: insert });
      }
      if (edits.length > 0) {
        undoStack = { edits, after: deps.getText() };
        deps.done?.();
      }
      cur = -1;
      search();
      const base = `${edits.length}곳을 바꿨어요.`;
      return skipped > 0 ? `${base} 잠긴 구역 ${skipped}곳은 건너뛰었어요.` : base;
    },
    undo() {
      if (!undoStack) return FIND_MESSAGES.NO_UNDO;
      if (deps.getText() !== undoStack.after) return FIND_MESSAGES.STALE;
      const { edits } = undoStack;
      // 적용 반대 순서로 되돌린다(각 좌표는 그 편집 직후 본문 기준).
      for (let i = edits.length - 1; i >= 0; i--) {
        const e = edits[i]!;
        if (!deps.applyEdit({ start: e.start, end: e.start + e.newText.length }, e.oldText)) {
          // 본문은 아직 일부만 되돌아간 상태: 남은 것은 포기하고 알린다.
          undoStack = null;
          deps.done?.();
          search();
          return FIND_MESSAGES.LOCKED;
        }
        shiftScope(e.start, e.oldText.length - e.newText.length);
      }
      undoStack = null;
      deps.done?.();
      cur = -1;
      search();
      return FIND_MESSAGES.UNDONE;
    },
    canUndo: () => undoStack !== null,
    counter,
    matches: () => list.slice(),
    block(query, msg) {
      blocked = { query, msg };
      search();
    },
  };
}

export interface FindPanelHooks {
  /** 지금 편집기 선택 구간. */
  getSelection(): { start: number; end: number };
  /** 0144: 워커로 보낼 지금 본문. */
  getText?(): string;
  onStatus?(msg: string): void;
  onClose?(): void;
  /** 0144: 정규식 검색을 먼저 돌려 볼 워커. 없으면 식 모양 가드만. */
  makeProbeWorker?(): ProbeWorker;
}

export const FIND_DEBOUNCE_MS = 150; // 0144

export interface FindPanel {
  el: HTMLElement;
  open(): void;
  close(): void;
  isOpen(): boolean;
  /** 본문이 바뀐 뒤 N/M을 다시 센다. */
  refresh(): void;
}

export function createFindPanel(ctl: FindReplaceController, hooks: FindPanelHooks): FindPanel {
  const el = document.createElement('section');
  el.className = 'rp-find';
  el.setAttribute('aria-label', '찾기·바꾸기');
  el.hidden = true;

  const mkInput = (label: string): HTMLInputElement => {
    const i = document.createElement('input');
    i.type = 'text';
    i.className = 'rp-find-input';
    i.setAttribute('aria-label', label);
    i.placeholder = label;
    i.spellcheck = false;
    return i;
  };
  const mkCheck = (label: string): { wrap: HTMLLabelElement; box: HTMLInputElement } => {
    const wrap = document.createElement('label');
    wrap.className = 'rp-find-opt';
    const box = document.createElement('input');
    box.type = 'checkbox';
    const t = document.createElement('span');
    t.textContent = label;
    wrap.append(box, t);
    return { wrap, box };
  };
  const mkBtn = (label: string): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'rp-find-btn';
    b.textContent = label;
    return b;
  };

  const q = mkInput('찾을 말');
  const r = mkInput('바꿀 말');
  const count = document.createElement('span');
  count.className = 'rp-find-count';
  count.setAttribute('aria-live', 'polite');
  count.textContent = '0/0';
  const re = mkCheck('정규식');
  const cs = mkCheck('대소문자 구분');
  const ww = mkCheck('단어 단위'); // 0165
  const sel = mkCheck('선택 영역만');
  const prevB = mkBtn('이전');
  const nextB = mkBtn('다음');
  const oneB = mkBtn('바꾸기');
  const allB = mkBtn('모두 바꾸기');
  const undoB = mkBtn('되돌리기');
  const closeB = mkBtn('닫기');

  const row1 = document.createElement('div');
  row1.className = 'rp-find-row';
  row1.append(q, count, prevB, nextB);
  const row2 = document.createElement('div');
  row2.className = 'rp-find-row';
  row2.append(r, oneB, allB, undoB);
  const row3 = document.createElement('div');
  row3.className = 'rp-find-row';
  row3.append(re.wrap, cs.wrap, ww.wrap, sel.wrap, closeB);
  el.append(row1, row2, row3);

  const say = (msg: string): void => {
    count.textContent = ctl.counter();
    undoB.disabled = !ctl.canUndo();
    hooks.onStatus?.(msg);
  };
  // 0144: 정규식 모드는 워커에서 먼저 돌려 보고(1,200 ms 워치독), 끝난 뒤에만 메인 스레드 검색.
  const probe = hooks.makeProbeWorker ? createRegexProbe(hooks.makeProbeWorker) : null;
  let probeSeq = 0;
  const paint = (): void => {
    count.textContent = ctl.counter();
    undoB.disabled = !ctl.canUndo();
  };
  const guarded = (apply: () => void): void => {
    const s0 = ctl.state();
    const query = q.value;
    const regex = re.box.checked;
    if (!probe || !regex || query === '' || !checkRegexSafety(query).ok) {
      apply();
      paint();
      return;
    }
    const my = ++probeSeq;
    hooks.onStatus?.(FIND_MESSAGES.SEARCHING);
    void probe.run(hooks.getText ? hooks.getText() : '', query, { caseSensitive: cs.box.checked, scope: s0.scope }).then((r) => {
      if (my !== probeSeq) return; // 더 새 입력이 있다
      if (r === 'timeout') {
        ctl.block(query, FIND_MESSAGES.TIMEOUT); // 먼저 막고 나서 상태만 반영(메인 스레드 실행 0)
        apply();
        hooks.onStatus?.(FIND_MESSAGES.TIMEOUT);
      } else {
        apply();
        hooks.onStatus?.(ctl.refresh());
      }
      paint();
    });
  };
  const syncNow = (): void => {
    const s = hooks.getSelection();
    guarded(() =>
      ctl.setState({
        query: q.value,
        replacement: r.value,
        regex: re.box.checked,
        caseSensitive: cs.box.checked,
        wholeWord: ww.box.checked,
        scope: sel.box.checked && s.end > s.start ? { start: s.start, end: s.end } : sel.box.checked ? ctl.state().scope : null,
      }),
    );
  };
  const syncLater = debounce(syncNow, FIND_DEBOUNCE_MS);
  const sync = (): void => syncLater.call();
  q.addEventListener('input', sync); // 0151 (BUG-1081-1): 0144에서 빠진 찾기칸 입력 배선 복원. 150 ms 디바운스 경유
  const refreshLater = debounce(() => guarded(() => ctl.refresh()), FIND_DEBOUNCE_MS);
  r.addEventListener('input', () => ctl.setState({ replacement: r.value }));
  for (const c of [re.box, cs.box, ww.box, sel.box]) c.addEventListener('change', syncNow);
  prevB.addEventListener('click', () => (syncLater.flush(), say(ctl.prev())));
  nextB.addEventListener('click', () => (syncLater.flush(), say(ctl.next())));
  oneB.addEventListener('click', () => (syncLater.flush(), say(ctl.replaceOne())));
  allB.addEventListener('click', () => (syncLater.flush(), say(ctl.replaceAll())));
  undoB.addEventListener('click', () => say(ctl.undo()));
  closeB.addEventListener('click', () => panel.close());
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      syncLater.flush();
      say(e.shiftKey ? ctl.prev() : ctl.next());
    } else if (e.key === 'Escape') {
      e.preventDefault();
      panel.close();
    }
  });
  r.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      panel.close();
    }
  });
  undoB.disabled = true;

  const panel: FindPanel = {
    el,
    open() {
      el.hidden = false;
      const s = hooks.getSelection();
      if (sel.box.checked && s.end > s.start) ctl.setState({ scope: { start: s.start, end: s.end } });
      q.focus();
      q.select();
      count.textContent = ctl.counter();
    },
    close() {
      el.hidden = true;
      syncLater.cancel();
      refreshLater.cancel();
      hooks.onClose?.();
    },
    isOpen: () => !el.hidden,
    refresh() {
      if (el.hidden) return;
      refreshLater.call(); // 0144: 본문 입력마다 바로 다시 찾지 않는다
    },
  };
  return panel;
}
