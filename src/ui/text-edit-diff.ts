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
  return { edit: { start, end: prev.length - tail }, insertedLength: next.length - tail - start };
}
