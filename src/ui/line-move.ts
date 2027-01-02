// 0163 1043 P1 편집 보조: Alt+↑/↓로 커서 줄(선택이 걸친 줄 전체)을 한 줄 위·아래로 옮긴다.
// format.ts와 같은 편집안 1개([start, end) 교체)를 돌려주므로 실행 취소 1회로 되돌아간다.
import type { FormatEdit } from './format';

export type LineMoveDir = 'up' | 'down';

/** Alt+ArrowUp/Down만(Ctrl·Meta·Shift 조합 제외: AltGr·선택 확장과 충돌 0). */
export function lineMoveFromKey(e: { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }): LineMoveDir | null {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null;
  return e.key === 'ArrowUp' ? 'up' : e.key === 'ArrowDown' ? 'down' : null;
}

/** 옮길 곳이 없으면(맨 윗줄에서 위로, 맨 아랫줄에서 아래로) null. */
export function lineMoveEdit(dir: LineMoveDir, value: string, selStart: number, selEnd: number): FormatEdit | null {
  const s = Math.min(Math.max(Math.min(selStart, selEnd), 0), value.length);
  let e = Math.min(Math.max(Math.max(selStart, selEnd), 0), value.length);
  // 선택이 다음 줄 맨 앞에서 끝나면 그 줄은 포함하지 않는다.
  if (e > s && value[e - 1] === '\n') e -= 1;
  const a = value.lastIndexOf('\n', s - 1) + 1;
  let b = value.indexOf('\n', e);
  if (b === -1) b = value.length;
  const block = value.slice(a, b);
  if (dir === 'up') {
    if (a === 0) return null;
    const pa = value.lastIndexOf('\n', a - 2) + 1;
    const prev = value.slice(pa, a - 1);
    const insert = block + '\n' + prev;
    const shift = -(prev.length + 1);
    return { start: pa, end: b, insert, selStart: selStart + shift, selEnd: selEnd + shift };
  }
  if (b === value.length) return null;
  let nb = value.indexOf('\n', b + 1);
  if (nb === -1) nb = value.length;
  const next = value.slice(b + 1, nb);
  const insert = next + '\n' + block;
  const shift = next.length + 1;
  return { start: a, end: nb, insert, selStart: selStart + shift, selEnd: selEnd + shift };
}
