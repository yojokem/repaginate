// 배선 C (1251-피클): 접힌 패널을 열지 않아도 보이는 구역 막대. 참조: Figma 속성 패널(선택한 프레임의 설정만 보임), Notion 블록 메뉴.
// - 문서 단 수와, 커서가 놓인 구역의 이름·단 수·이동·복제·합치기·되돌리기를 한 줄에 둔다.
// - 무료 100% · 게이트 없음 · 네트워크 0 · 저장소 0. 글자는 textContent만 쓴다.
import type { TextRange } from '../lib/change-tracking';
import { VALID_ZONE_COLUMNS, type ZoneColumns } from '../lib/zones';
import { zoneRowText, type ZoneController } from './zone-panel';

export const ZONE_BAR_TEXT = {
  NO_ZONE: '구역 밖이에요',
  DOC_COLUMNS: '문서 단 수를 바꿨어요.',
} as const;

export interface ZoneBarDeps {
  ctl: ZoneController;
  getText(): string;
  getSelection(): TextRange;
  getDocColumns(): ZoneColumns | undefined;
  setDocColumns(next: ZoneColumns | undefined): void;
  /** 구역 작업 뒤: 글이 바뀌었으면 text를 편집창에 넣고 다시 조판한다. */
  onChange(text: string | undefined): void;
  /** 글이 바뀐 뒤 커서를 이 위치로 옮긴다. */
  setCaret(offset: number): void;
  onStatus(msg: string): void;
}

export interface ZoneBar {
  el: HTMLElement;
  refresh(): void;
  history(kind: 'undo' | 'redo'): void;
}

function button(label: string, aria: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.setAttribute('aria-label', aria);
  b.title = aria;
  b.addEventListener('mousedown', (ev) => ev.preventDefault()); // 편집창 선택이 풀리지 않게
  return b;
}

function columnSelect(aria: string): HTMLSelectElement {
  const s = document.createElement('select');
  s.setAttribute('aria-label', aria);
  const base = document.createElement('option');
  base.value = '';
  base.textContent = '기본';
  s.append(base);
  for (const n of VALID_ZONE_COLUMNS) {
    const o = document.createElement('option');
    o.value = String(n);
    o.textContent = `${n}단`;
    s.append(o);
  }
  return s;
}

const readColumns = (v: string): ZoneColumns | undefined => VALID_ZONE_COLUMNS.find((n) => String(n) === v);

export function createZoneBar(deps: ZoneBarDeps): ZoneBar {
  const { ctl } = deps;
  const el = document.createElement('div');
  el.className = 'rp-zone-bar';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', '단과 구역');

  const docLabel = document.createElement('span');
  docLabel.textContent = '문서';
  const docSel = columnSelect('문서 단 수');
  const addBtn = button('구역 만들기', '선택한 부분을 구역으로 만들기');
  const name = document.createElement('span');
  name.className = 'rp-zone-bar-name';
  const zoneSel = columnSelect('이 구역의 단 수');
  const up = button('위로', '이 구역을 앞 구역과 바꾸기');
  const down = button('아래로', '이 구역을 다음 구역과 바꾸기');
  const dup = button('복제', '이 구역 복제');
  const merge = button('합치기', '다음 구역과 합치기');
  const undo = button('구역 되돌리기', '구역 작업 되돌리기 (Ctrl/⌘+Alt+Z)');
  const redo = button('다시', '구역 작업 다시 실행 (Ctrl/⌘+Alt+Shift+Z)');
  el.append(docLabel, docSel, addBtn, name, zoneSel, up, down, dup, merge, undo, redo);

  let current: string | null = null;
  const refresh = (): void => {
    const rows = ctl.rows();
    const z = ctl.at(deps.getSelection().start);
    current = z?.id ?? null;
    docSel.value = String(deps.getDocColumns() ?? '');
    name.textContent = z ? zoneRowText(z) : rows.length > 0 ? ZONE_BAR_TEXT.NO_ZONE : '';
    zoneSel.value = String(z?.style?.columns ?? '');
    const i = z ? rows.indexOf(z) : -1;
    zoneSel.disabled = !z;
    up.disabled = i <= 0;
    down.disabled = i < 0 || i >= rows.length - 1;
    merge.disabled = down.disabled;
    dup.disabled = !z;
    undo.disabled = !ctl.canUndo();
    redo.disabled = !ctl.canRedo();
    for (const b of [name, zoneSel, up, down, dup, merge]) b.hidden = rows.length === 0;
    for (const b of [undo, redo]) b.hidden = rows.length === 0 && !ctl.canUndo() && !ctl.canRedo();
  };
  const done = (msg: string): void => {
    const text = ctl.takeText();
    const moved = ctl.rows().find((z) => z.id === current); // 글이 옮겨져도 만지던 구역을 계속 가리킨다
    deps.onChange(text);
    if (text !== undefined && moved) deps.setCaret(moved.range.start);
    deps.onStatus(msg);
    refresh();
  };
  const onZone = (run: (id: string) => string) => (): void => {
    if (current !== null) done(run(current));
  };
  docSel.addEventListener('change', () => {
    deps.setDocColumns(readColumns(docSel.value));
    done(ZONE_BAR_TEXT.DOC_COLUMNS);
  });
  addBtn.addEventListener('click', () => done(ctl.add(deps.getSelection(), deps.getText().length)));
  zoneSel.addEventListener('change', onZone((id) => ctl.setColumns(id, readColumns(zoneSel.value))));
  up.addEventListener('click', onZone((id) => ctl.move(id, 'up', deps.getText())));
  down.addEventListener('click', onZone((id) => ctl.move(id, 'down', deps.getText())));
  dup.addEventListener('click', onZone((id) => ctl.duplicate(id, deps.getText())));
  merge.addEventListener('click', onZone((id) => ctl.mergeNext(id)));
  const history = (kind: 'undo' | 'redo'): void => done(ctl[kind](deps.getText()));
  undo.addEventListener('click', () => history('undo'));
  redo.addEventListener('click', () => history('redo'));
  refresh();
  return { el, refresh, history };
}
