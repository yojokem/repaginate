// 0079 (810 §5-1 · §8-b): TOP7-⑦ 편집 주체별 커서 포인트·인라인 변경 추적의 데이터 스키마 자리(타입 전용).
// - 런타임 코드·의존성 0. v0.1에서는 어디서도 만들거나 저장하지 않는다(import 0).
// - 로컬 표시(색상 바 + 출처 배지 + Accept/Reject)와 v0.3 멀티 커서(presence)가 같은 모양을 쓰도록 미리 연다.
// - .rpage에 실을 때는 RpageMeta 옆 선택 필드로만 두고, 모르는 키·잘못된 값은 parseMeta 방침대로 버린다(하위 호환).

export type ActorType = 'human' | 'ai';

/** 변경을 만든 주체. color는 UI 토큰 이름 또는 #RRGGBB, label은 화면 표시용(내부 id 노출 금지). */
export interface ActorRef {
  actorId: string;
  actorType: ActorType;
  color: string;
  label?: string;
}

/** textarea 기준 UTF-16 오프셋 구간(format.ts FormatEdit의 start/end와 같은 단위). */
export interface TextRange {
  start: number;
  end: number;
}

/** 로컬 출처 배지 종류: AI 편집 · 외부 붙여넣기 · 이전 스냅샷 대비 변경. */
export type ChangeSource = 'ai' | 'paste' | 'rev';

export type ChangeKind = 'insert' | 'replace' | 'delete';
export type ChangeStatus = 'pending' | 'accepted' | 'rejected';

export interface ChangeRecord {
  id: string;
  actor: ActorRef;
  range: TextRange;
  kind: ChangeKind;
  source: ChangeSource;
  /** epoch ms */
  at: number;
  status?: ChangeStatus;
}

/** v0.3 presence(멀티 커서)용. 로컬 단계에서는 쓰지 않는다. */
export interface CursorPresence {
  actor: ActorRef;
  caret: number;
  selection?: TextRange;
}
