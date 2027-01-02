// 배선 C (1251-피클): 구역 이동·복제는 표시가 아니라 본문 글까지 함께 옮긴다(Zone = 독립 레이어). 순수 함수.
import { duplicateZone, type DocZones, type ZoneDef } from './zones';

export type ZoneTextResult =
  | { ok: true; text: string; doc: DocZones }
  | { ok: false; reason: 'missing' | 'edge' | 'locked' | 'limit' | 'invalid' | 'overlap' | 'duplicate' };

const shift = (z: ZoneDef, by: number): ZoneDef => ({ ...z, range: { start: z.range.start + by, end: z.range.end + by } });
const sep = (left: string, right: string): string => (left === '' || right === '' || left.endsWith('\n') || right.startsWith('\n') ? '' : '\n');

/** 이웃 구역과 자리를 바꾼다. 둘 사이 글은 제자리에 둔다. 둘 중 하나라도 잠겨 있으면 거부. */
export function moveZoneText(doc: DocZones | undefined, text: string, id: string, dir: 'up' | 'down'): ZoneTextResult {
  const zones = doc?.zones ?? [];
  const i = zones.findIndex((z) => z.id === id);
  if (i < 0) return { ok: false, reason: 'missing' };
  const j = dir === 'up' ? i - 1 : i + 1;
  if (j < 0 || j >= zones.length) return { ok: false, reason: 'edge' };
  const a = zones[Math.min(i, j)];
  const b = zones[Math.max(i, j)];
  if (a.locked || b.locked) return { ok: false, reason: 'locked' };
  const ta = text.slice(a.range.start, a.range.end);
  const tb = text.slice(b.range.start, b.range.end);
  const gap = text.slice(a.range.end, b.range.start);
  const post = text.slice(b.range.end);
  const mid = gap + sep(tb + gap, ta);
  const tail = sep(ta, post);
  const nb = { ...b, range: { start: a.range.start, end: a.range.start + tb.length } };
  const aStart = nb.range.end + mid.length;
  const na = { ...a, range: { start: aStart, end: aStart + ta.length } };
  const grow = mid.length - gap.length + tail.length;
  const next = zones.map((z) => (z === a ? nb : z === b ? na : z.range.start >= b.range.end ? shift(z, grow) : z));
  return { ok: true, text: text.slice(0, a.range.start) + tb + mid + ta + tail + post, doc: { version: 1, zones: next } };
}

/** 구역의 글과 설정을 바로 아래에 한 벌 더 만든다. */
export function duplicateZoneText(doc: DocZones | undefined, text: string, id: string, newId: string): ZoneTextResult {
  const src = doc?.zones.find((z) => z.id === id);
  if (!doc || !src) return { ok: false, reason: 'missing' };
  const body = text.slice(src.range.start, src.range.end);
  const lead = body.endsWith('\n') ? '\n' : '\n\n';
  const post = text.slice(src.range.end);
  const tail = sep(body, post);
  const added = lead.length + body.length + tail.length;
  const nextText = text.slice(0, src.range.end) + lead + body + tail + post;
  const moved: DocZones = { version: 1, zones: doc.zones.map((z) => (z.range.start >= src.range.end ? shift(z, added) : z)) };
  const start = src.range.end + lead.length;
  const r = duplicateZone(moved, id, newId, { start, end: start + body.length }, nextText.length);
  if (!r.ok) return r;
  return { ok: true, text: nextText, doc: r.doc as DocZones };
}
