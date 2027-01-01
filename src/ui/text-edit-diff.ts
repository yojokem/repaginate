// 0103 (935 §6-2): 입력 전후 본문 두 값에서 바뀐 한 구간을 구한다 (순수 함수 · DOM 없음 · 네트워크 0 · 게이트 없음).
// - 자유 구역 app.ts 배선 때 rebaseZones(applyEdit) 입력값으로 쓴다. 이번 커밋은 미배선.
import type { TextRange } from '../lib/change-tracking';

export interface TextEditDiff {
  /** 이전 본문 기준 바뀐 구간 */
  edit: TextRange;
  /** 새로 들어간 글자 수 */
  insertedLength: number;
}

/** 같으면 null. 공통 앞부분·뒷부분을 뺀 한 구간만 돌려준다. */
export function diffTextEdit(prev: string, next: string): TextEditDiff | null {
  if (prev === next) return null;
  const max = Math.min(prev.length, next.length);
  let start = 0;
  while (start < max && prev.charCodeAt(start) === next.charCodeAt(start)) start++;
  let tail = 0;
  while (
    tail < max - start &&
    prev.charCodeAt(prev.length - 1 - tail) === next.charCodeAt(next.length - 1 - tail)
  ) tail++;
  // 0105 LOW-938-1: 서러게이트 쌍(이모지 등) 한가운데서 자르지 않는다.
  const isHi = (c: number) => c >= 0xd800 && c <= 0xdbff;
  const isLo = (c: number) => c >= 0xdc00 && c <= 0xdfff;
  if (start > 0 && isHi(prev.charCodeAt(start - 1)) && (isLo(prev.charCodeAt(start)) || isLo(next.charCodeAt(start)))) start--;
  if (tail > 0 && isLo(prev.charCodeAt(prev.length - tail)) && start < prev.length - tail) {
    const c = prev.charCodeAt(prev.length - tail - 1);
    const d = next.charCodeAt(next.length - tail - 1);
    if (isHi(c) || isHi(d)) tail--;
  }
  return { edit: { start, end: prev.length - tail }, insertedLength: next.length - tail - start };
}

/**
 * 0105 LOW-938-2: 같은 글자가 이어질 때 커서(selectionEnd) 위치로 순수 삽입·삭제 구간을 고른다.
 * 커서 위치가 같은 결과를 만들 때만 옮기고, 아니면 diffTextEdit 결과 그대로.
 */
export function diffTextEditAt(prev: string, next: string, caret: number): TextEditDiff | null {
  const d = diffTextEdit(prev, next);
  if (!d || !Number.isInteger(caret)) return d;
  const del = d.edit.end - d.edit.start;
  // 0107 LOW-947-1: 옮긴 구간 끝이 서러게이트 쌍 한가운데면 옮기지 않는다.
  const mid = (t: string, i: number) =>
    i > 0 && i < t.length && t.charCodeAt(i - 1) >= 0xd800 && t.charCodeAt(i - 1) <= 0xdbff && t.charCodeAt(i) >= 0xdc00 && t.charCodeAt(i) <= 0xdfff;
  if (del === 0 && d.insertedLength > 0) {
    const s = caret - d.insertedLength;
    if (s >= 0 && s !== d.edit.start && !mid(prev, s) && !mid(next, s) && !mid(next, s + d.insertedLength) && next.slice(0, s) === prev.slice(0, s) && next.slice(s + d.insertedLength) === prev.slice(s)) {
      return { edit: { start: s, end: s }, insertedLength: d.insertedLength };
    }
  } else if (d.insertedLength === 0 && del > 0) {
    const s = caret;
    if (s >= 0 && s !== d.edit.start && s + del <= prev.length && !mid(prev, s) && !mid(prev, s + del) && !mid(next, s) && prev.slice(0, s) === next.slice(0, s) && prev.slice(s + del) === next.slice(s)) {
      return { edit: { start: s, end: s + del }, insertedLength: 0 };
    }
  }
  return d;
}
