// 0090 (879 RUNWAY · 889 §7-2 · SPEC-v1 F-13 · §3-A): 자유 구역 Zone 스키마/코어(순수 함수).
// - 무료 100% 개방(842 §3): Pro 게이트 참조 0, 게이트 신설 0.
// - locked는 사용자가 건 구역 잠금이며 Pro 잠금이 아니다. 문서 전체 편집 잠금 0.
// - .rpage 저장: rpage-io의 선택 필드 `zones?: DocZones`(version 1). schemaVersion은 1 그대로(1251 배선 A).
// - 파싱은 parseMeta 방침: 모르는 키·잘못된 값은 버린다(에러 아님). Zone 없는 문서 결과 불변.
// - 런타임 의존성·네트워크·DOM·저장소 접근 0.
import type { TextRange } from './change-tracking';
import { VALID_MARGIN_MM, VALID_FONT_PT, type MarginMm, type FontPt } from './rpage-io';

export type ZoneKind = 'block' | 'callout' | 'aside' | 'box';
export const VALID_ZONE_KINDS: readonly ZoneKind[] = ['block', 'callout', 'aside', 'box'];

export type ZoneColumns = 1 | 2 | 3 | 4;
export const VALID_ZONE_COLUMNS: readonly ZoneColumns[] = [1, 2, 3, 4];

/** 허용 단 수(1~4)만 돌려준다. 그 밖은 undefined. */
export function parseColumns(v: unknown): ZoneColumns | undefined {
  return typeof v === 'number' && (VALID_ZONE_COLUMNS as readonly number[]).includes(v) ? (v as ZoneColumns) : undefined;
}

export interface ZoneStyle {
  marginMm?: MarginMm;
  fontPt?: FontPt;
  /** W2: 구역별 단 수(1~4). 기본(미설정)은 문서 전역 설정을 따른다. */
  columns?: ZoneColumns;
}

export interface ZoneDef {
  id: string;
  kind: ZoneKind;
  /** textarea 기준 UTF-16 오프셋, start < end */
  range: TextRange;
  label?: string;
  style?: ZoneStyle;
  /** 사용자가 건 구역 잠금(Pro 잠금 아님). 기본 false */
  locked?: boolean;
  /** F-15 AI 브리지 허용. 기본 false(명시 true만 허용) */
  aiEdit?: boolean;
}

export interface DocZones {
  version: 1;
  zones: ZoneDef[];
}

export const MAX_ZONES = 32;
export const MAX_ZONE_LABEL_CHARS = 40;
const ZONE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function sanitizeLabel(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  // eslint-disable-next-line no-control-regex
  const cleaned = v.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
  const out = Array.from(cleaned).slice(0, MAX_ZONE_LABEL_CHARS).join('');
  return out.length > 0 ? out : undefined;
}

function parseStyle(v: unknown): ZoneStyle | undefined {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const out: ZoneStyle = {};
  if (typeof o.marginMm === 'number' && (VALID_MARGIN_MM as readonly number[]).includes(o.marginMm)) out.marginMm = o.marginMm as MarginMm;
  if (typeof o.fontPt === 'number' && (VALID_FONT_PT as readonly number[]).includes(o.fontPt)) out.fontPt = o.fontPt as FontPt;
  if (typeof o.columns === 'number' && (VALID_ZONE_COLUMNS as readonly number[]).includes(o.columns)) out.columns = o.columns as ZoneColumns;
  return Object.keys(out).length > 0 ? out : undefined;
}

/** 구역 1개 정화. 본문 길이(textLength) 밖·빈 구간·잘못된 kind/id는 null. */
export function parseZone(v: unknown, textLength: number): ZoneDef | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (typeof o.id !== 'string' || !ZONE_ID_RE.test(o.id)) return null;
  if (typeof o.kind !== 'string' || !(VALID_ZONE_KINDS as readonly string[]).includes(o.kind)) return null;
  const r = o.range as Record<string, unknown> | null | undefined;
  if (typeof r !== 'object' || r === null) return null;
  const { start, end } = r;
  if (typeof start !== 'number' || typeof end !== 'number') return null;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return null;
  if (start < 0 || end <= start || end > textLength) return null;
  const z: ZoneDef = { id: o.id, kind: o.kind as ZoneKind, range: { start, end } };
  const label = sanitizeLabel(o.label);
  if (label) z.label = label;
  const style = parseStyle(o.style);
  if (style) z.style = style;
  if (o.locked === true) z.locked = true;
  if (o.aiEdit === true) z.aiEdit = true;
  return z;
}

/**
 * DocZones 정화(버림 규칙): version 1만, 잘못된 구역 버림, 같은 id는 앞의 것만,
 * start 오름차순 정렬 후 앞 구역과 겹치면 뒤 구역 버림, MAX_ZONES 초과분 버림.
 * 남는 구역이 0이면 undefined(Zone 없는 문서와 동일).
 */
export function parseZones(v: unknown, textLength: number): DocZones | undefined {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  if (o.version !== 1 || !Array.isArray(o.zones)) return undefined;
  const seen = new Set<string>();
  const valid: ZoneDef[] = [];
  for (const raw of o.zones) {
    const z = parseZone(raw, textLength);
    if (!z || seen.has(z.id)) continue;
    seen.add(z.id);
    valid.push(z);
  }
  valid.sort((a, b) => a.range.start - b.range.start || a.range.end - b.range.end);
  const out: ZoneDef[] = [];
  for (const z of valid) {
    const prev = out[out.length - 1];
    if (prev && z.range.start < prev.range.end) continue;
    out.push(z);
    if (out.length >= MAX_ZONES) break;
  }
  return out.length > 0 ? { version: 1, zones: out } : undefined;
}

function overlaps(a: TextRange, b: TextRange): boolean {
  return a.start < b.end && b.start < a.end;
}

/** offset이 속한 구역(start ≤ offset < end). 없으면 undefined. */
export function zoneAt(doc: DocZones | undefined, offset: number): ZoneDef | undefined {
  return doc?.zones.find((z) => z.range.start <= offset && offset < z.range.end);
}

/**
 * 편집 구간이 잠긴 구역을 건드리면 true. 삽입(start===end)은 잠긴 구역 안쪽(start < pos < end)일 때만 막고,
 * 경계 바로 앞·뒤 삽입은 허용한다. 잠금 없는 문서·Zone 없는 문서는 항상 false(편집 잠금 0).
 */
export function isEditBlocked(doc: DocZones | undefined, edit: TextRange): boolean {
  if (!doc) return false;
  return doc.zones.some((z) => {
    if (!z.locked) return false;
    if (edit.start === edit.end) return z.range.start < edit.start && edit.start < z.range.end;
    return overlaps(z.range, edit);
  });
}

/** F-15용: 구역 id가 있고 aiEdit === true, 잠금 아님일 때만 허용. */
export function canAiEditZone(doc: DocZones | undefined, zoneId: string): boolean {
  const z = doc?.zones.find((x) => x.id === zoneId);
  return !!z && z.aiEdit === true && z.locked !== true;
}

/**
 * F-15 실배선: 편집 구간(edit)을 AI가 고쳐도 되는지 판정(순수). edit을 완전히 포함하는 구역이 있고
 * 그 구역이 canAiEditZone이어야 true. 구역 밖·잠긴 구역·aiEdit 미설정 구역·Zone 없는 문서는 항상 false
 * (기본 차단 · Pro 게이트 아님 · 무료 100%).
 */
export function isAiEditAllowed(doc: DocZones | undefined, edit: TextRange): boolean {
  if (!doc) return false;
  const z = doc.zones.find((x) => x.range.start <= edit.start && edit.end <= x.range.end);
  return !!z && canAiEditZone(doc, z.id);
}

/** 구역의 자유 편집 모드(표시용): locked가 최우선, 그다음 aiEdit, 나머지는 free. */
export type ZoneMode = 'free' | 'locked' | 'ai-only';
export function zoneMode(z: ZoneDef): ZoneMode {
  if (z.locked) return 'locked';
  if (z.aiEdit) return 'ai-only';
  return 'free';
}

/** 사용자가 건 AI 편집 허용(기본 false). locked 구역은 canAiEditZone에서 항상 불허로 계산된다. */
export function setZoneAiEdit(doc: DocZones | undefined, id: string, aiEdit: boolean): ZoneOpResult {
  const zones = doc?.zones ?? [];
  if (!zones.some((x) => x.id === id)) return { ok: false, reason: 'missing' };
  const next = zones.map((x) => {
    if (x.id !== id) return x;
    const { aiEdit: _drop, ...rest } = x;
    return aiEdit ? { ...rest, aiEdit: true } : rest;
  });
  return { ok: true, doc: { version: 1, zones: next } };
}

export type ZoneOpResult = { ok: true; doc: DocZones | undefined } | { ok: false; reason: 'invalid' | 'overlap' | 'limit' | 'duplicate' | 'missing' };

/** 구역 추가(순수). 겹침·중복 id·상한은 거부하고 원본은 그대로. */
export function addZone(doc: DocZones | undefined, def: unknown, textLength: number): ZoneOpResult {
  const z = parseZone(def, textLength);
  if (!z) return { ok: false, reason: 'invalid' };
  const zones = doc?.zones ?? [];
  if (zones.some((x) => x.id === z.id)) return { ok: false, reason: 'duplicate' };
  if (zones.length >= MAX_ZONES) return { ok: false, reason: 'limit' };
  if (zones.some((x) => overlaps(x.range, z.range))) return { ok: false, reason: 'overlap' };
  const next = [...zones, z].sort((a, b) => a.range.start - b.range.start);
  return { ok: true, doc: { version: 1, zones: next } };
}

/** 구역 삭제(본문은 그대로, 구역 표시만 해제). 마지막 구역이면 undefined. */
export function removeZone(doc: DocZones | undefined, id: string): ZoneOpResult {
  const zones = doc?.zones ?? [];
  if (!zones.some((x) => x.id === id)) return { ok: false, reason: 'missing' };
  const next = zones.filter((x) => x.id !== id);
  return { ok: true, doc: next.length > 0 ? { version: 1, zones: next } : undefined };
}

/** 사용자 잠금 켜고 끄기(무료). */
export function setZoneLocked(doc: DocZones | undefined, id: string, locked: boolean): ZoneOpResult {
  const zones = doc?.zones ?? [];
  if (!zones.some((x) => x.id === id)) return { ok: false, reason: 'missing' };
  const next = zones.map((x) => {
    if (x.id !== id) return x;
    const { locked: _drop, ...rest } = x;
    return locked ? { ...rest, locked: true } : rest;
  });
  return { ok: true, doc: { version: 1, zones: next } };
}

/** W2: 구역별 포맷 옵션(여백·글자 크기·단수) 덮어쓰기. 빈 style({})은 오버라이드 해제(전역 설정 따름). */
export function setZoneStyle(doc: DocZones | undefined, id: string, style: unknown): ZoneOpResult {
  const zones = doc?.zones ?? [];
  if (!zones.some((x) => x.id === id)) return { ok: false, reason: 'missing' };
  const cleaned = parseStyle(style);
  const next = zones.map((x) => {
    if (x.id !== id) return x;
    const { style: _drop, ...rest } = x;
    return cleaned ? { ...rest, style: cleaned } : rest;
  });
  return { ok: true, doc: { version: 1, zones: next } };
}

/** W2: 구역 복제(순수). id 쪽 설정(kind·label·style·locked·aiEdit)을 그대로 새 범위(newRange)에 복제한다. */
export function duplicateZone(doc: DocZones | undefined, id: string, newId: string, newRange: TextRange, textLength: number): ZoneOpResult {
  const zones = doc?.zones ?? [];
  const src = zones.find((x) => x.id === id);
  if (!src) return { ok: false, reason: 'missing' };
  const def: Record<string, unknown> = { id: newId, kind: src.kind, range: newRange };
  if (src.label) def.label = src.label;
  if (src.style) def.style = src.style;
  if (src.locked) def.locked = src.locked;
  if (src.aiEdit) def.aiEdit = src.aiEdit;
  return addZone(doc, def, textLength);
}

/**
 * W2: 구역 병합(순수). 두 구역을 하나로 합쳐 두 구역의 범위를 모두 포함하는 최소 구간으로 만든다.
 * - 합친 구간이 제3의 구역과 겹치면 거부(overlap). 합친 뒤 id는 idA를 쓴다(idB는 사라짐).
 * - locked는 둘 중 하나라도 걸려 있으면 유지(보수적), aiEdit는 둘 다 허용했을 때만 유지(보수적).
 * - kind·label·style은 idA 쪽을 우선하고, 없으면 idB 쪽을 쓴다.
 */
export function mergeZones(doc: DocZones | undefined, idA: string, idB: string): ZoneOpResult {
  if (idA === idB) return { ok: false, reason: 'invalid' };
  const zones = doc?.zones ?? [];
  const a = zones.find((x) => x.id === idA);
  const b = zones.find((x) => x.id === idB);
  if (!a || !b) return { ok: false, reason: 'missing' };
  const range: TextRange = { start: Math.min(a.range.start, b.range.start), end: Math.max(a.range.end, b.range.end) };
  const others = zones.filter((x) => x.id !== idA && x.id !== idB);
  if (others.some((x) => overlaps(x.range, range))) return { ok: false, reason: 'overlap' };
  const merged: ZoneDef = { id: idA, kind: a.kind, range };
  const label = a.label ?? b.label;
  if (label) merged.label = label;
  const style = a.style ?? b.style;
  if (style) merged.style = style;
  if (a.locked || b.locked) merged.locked = true;
  if (a.aiEdit && b.aiEdit) merged.aiEdit = true;
  const next = [...others, merged].sort((x, y) => x.range.start - y.range.start);
  return { ok: true, doc: { version: 1, zones: next } };
}

/**
 * W2: 구역 재정렬(순수). 두 구역의 범위(위치)는 그대로 두고 설정(kind·label·style·locked·aiEdit)만 맞바꾼다.
 * 구역은 항상 본문 위치순으로 저장되므로(addZone·parseZones), "재정렬"은 배열 순서가 아니라 어느 구역이
 * 어느 설정을 가질지를 바꾸는 것으로 구현한다.
 */
export function reorderZones(doc: DocZones | undefined, idA: string, idB: string): ZoneOpResult {
  if (idA === idB) return { ok: false, reason: 'invalid' };
  const zones = doc?.zones ?? [];
  const a = zones.find((x) => x.id === idA);
  const b = zones.find((x) => x.id === idB);
  if (!a || !b) return { ok: false, reason: 'missing' };
  const next = zones.map((x) => {
    if (x.id === idA) return { ...b, id: idA, range: a.range };
    if (x.id === idB) return { ...a, id: idB, range: b.range };
    return x;
  });
  return { ok: true, doc: { version: 1, zones: next } };
}

/**
 * 본문 편집 후 구역 오프셋 재계산(순수). edit = 바뀐 구간(편집 전 기준) + 새로 들어간 글자 수.
 * - 편집이 구역 뒤면 그대로, 앞이면 이동, 구역 안이면 end만 조정.
 * - 구역과 일부만 겹치는 교체·삭제는 남은 부분으로 줄인다. 구역이 비면 버린다.
 * - 경계 삽입: start 위치 삽입은 구역 밖(앞), end 위치 삽입도 구역 밖(뒤).
 * 잠금 판정은 호출부가 isEditBlocked로 먼저 한다.
 */
export function rebaseZones(doc: DocZones | undefined, edit: TextRange, insertedLength: number): DocZones | undefined {
  if (!doc) return undefined;
  const delta = insertedLength - (edit.end - edit.start);
  const map = (p: number, side: 'start' | 'end'): number => {
    if (p < edit.start) return p;
    if (p > edit.end) return p + delta;
    if (edit.start === edit.end) return side === 'start' ? p + insertedLength : p; // p === edit.start
    // p가 삭제 구간 안 또는 경계: start는 편집 끝 뒤로, end는 편집 시작으로
    return side === 'start' ? (p === edit.start ? p : edit.start + insertedLength) : (p === edit.end ? p + delta : edit.start);
  };
  const zones: ZoneDef[] = [];
  for (const z of doc.zones) {
    const start = map(z.range.start, 'start');
    const end = map(z.range.end, 'end');
    if (end <= start) continue;
    zones.push({ ...z, range: { start, end } });
  }
  return zones.length > 0 ? { version: 1, zones } : undefined;
}
