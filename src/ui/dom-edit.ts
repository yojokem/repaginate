import type { FormatEdit } from './format';

/** 0047 LOW-549-2: applyEdit·helpShown을 app.ts 밖으로 빼 행동 테스트가 직접 실행하게 한다. */

export interface EditTarget {
  value: string;
  focus(): void;
  setSelectionRange(start: number, end: number): void;
  setRangeText(text: string, start: number, end: number, mode: 'end'): void;
  dispatchEvent(ev: Event): boolean;
}

export interface ExecDoc {
  execCommand?: (cmd: string, ui: boolean, value: string) => boolean;
}

/**
 * 실행 취소 스택 보존: insertText는 Ctrl/Cmd+Z 1회로 되돌아간다. 미지원 환경만 setRangeText + input 이벤트.
 * 0042 LOW-545-2: execCommand가 성공했으면 다시 쓰지 않는다(maxlength·IME 조합 중 검증 불일치 시 중복 삽입 방지).
 */
export function applyEditTo(
  target: EditTarget,
  doc: ExecDoc,
  ed: FormatEdit,
  warn: (msg: string) => void = (m) => console.warn(m),
  mkInput: () => Event = () => new Event('input', { bubbles: true }),
): void {
  target.focus();
  target.setSelectionRange(ed.start, ed.end);
  const ok = typeof doc.execCommand === 'function' && doc.execCommand('insertText', false, ed.insert);
  if (!ok) {
    target.setRangeText(ed.insert, ed.start, ed.end, 'end');
    target.dispatchEvent(mkInput());
  } else if (target.value.slice(ed.start, ed.start + ed.insert.length) !== ed.insert) {
    warn('[repaginate] format insert mismatch; left as the browser applied it');
  }
  target.setSelectionRange(ed.selStart, ed.selEnd);
}

export interface ShownNode {
  parentElement: ShownNode | null;
}

/**
 * root(제외) 까지 올라가며 display:none 조상이 있으면 숨김.
 * visibility는 자식이 visible로 되살릴 수 있으므로 자신만 본다. 0042 LOW-546-1: collapse도 hidden과 같다.
 */
export function isShownWithin<T extends ShownNode>(
  el: T,
  root: ShownNode,
  styleOf: (n: T) => { display: string; visibility: string },
): boolean {
  for (let n: T | null = el; n && n !== root; n = n.parentElement as T | null) {
    const cs = styleOf(n);
    if (cs.display === 'none') return false;
    if (n === el && (cs.visibility === 'hidden' || cs.visibility === 'collapse')) return false;
  }
  return true;
}
