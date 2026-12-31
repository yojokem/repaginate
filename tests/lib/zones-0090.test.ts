import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  parseZones, parseZone, zoneAt, isEditBlocked, canAiEditZone, addZone, removeZone, setZoneLocked, rebaseZones, MAX_ZONES,
  type DocZones,
} from '../../src/lib/zones';

const z = (id: string, start: number, end: number, extra: Record<string, unknown> = {}) => ({ id, kind: 'block', range: { start, end }, ...extra });

describe('0090 Zone 스키마/코어 (F-13, 무료 100%)', () => {
  it('버림 규칙: 잘못된 type·id·범위·겹침·중복 id 버림, version 1만', () => {
    const doc = parseZones({ version: 1, zones: [
      z('b', 10, 20), z('a', 0, 5), z('c', 15, 25), z('a', 30, 40), { ...z('d', 30, 31), kind: 'pro' },
      z('bad id', 30, 32), z('e', 40, 39), z('f', 50, 101), z('g', 60, 70, { label: ' 표\n지 ', style: { marginMm: 15, fontPt: 11 }, locked: 'yes', aiEdit: true }), 'x',
    ] }, 100);
    expect(doc?.zones.map((x) => x.id)).toEqual(['a', 'b', 'g']);
    expect(doc?.zones[2]).toEqual({ id: 'g', kind: 'block', range: { start: 60, end: 70 }, label: '표 지', style: { marginMm: 15 }, aiEdit: true });
    expect(parseZones({ version: 2, zones: [z('a', 0, 1)] }, 10)).toBeUndefined();
    expect(parseZones({ version: 1, zones: [] }, 10)).toBeUndefined();
    expect(parseZones(null, 10)).toBeUndefined();
    expect(parseZone(z('a', 0, 0), 10)).toBeNull();
  });
  it('MAX_ZONES 초과분 버림', () => {
    const zones = Array.from({ length: MAX_ZONES + 5 }, (_, i) => z(`z${i}`, i * 2, i * 2 + 1));
    expect(parseZones({ version: 1, zones }, 1000)?.zones.length).toBe(MAX_ZONES);
  });
  it('Zone 없는 문서: 편집 차단 0, zoneAt 없음, rebase 결과 undefined', () => {
    expect(isEditBlocked(undefined, { start: 0, end: 100 })).toBe(false);
    expect(zoneAt(undefined, 3)).toBeUndefined();
    expect(rebaseZones(undefined, { start: 0, end: 1 }, 5)).toBeUndefined();
  });
  it('locked 구역만 편집 차단, 경계 삽입은 허용', () => {
    const doc = parseZones({ version: 1, zones: [z('a', 10, 20, { locked: true }), z('b', 30, 40)] }, 100)!;
    expect(isEditBlocked(doc, { start: 15, end: 15 })).toBe(true);
    expect(isEditBlocked(doc, { start: 10, end: 10 })).toBe(false);
    expect(isEditBlocked(doc, { start: 20, end: 20 })).toBe(false);
    expect(isEditBlocked(doc, { start: 5, end: 11 })).toBe(true);
    expect(isEditBlocked(doc, { start: 20, end: 25 })).toBe(false);
    expect(isEditBlocked(doc, { start: 30, end: 40 })).toBe(false);
    expect(zoneAt(doc, 30)?.id).toBe('b');
    expect(zoneAt(doc, 40)).toBeUndefined();
  });
  it('canAiEditZone: aiEdit true이고 잠금 아님일 때만', () => {
    const doc = parseZones({ version: 1, zones: [z('a', 0, 5, { aiEdit: true }), z('b', 5, 9, { aiEdit: true, locked: true }), z('c', 9, 12)] }, 20);
    expect(canAiEditZone(doc, 'a')).toBe(true);
    expect(canAiEditZone(doc, 'b')).toBe(false);
    expect(canAiEditZone(doc, 'c')).toBe(false);
    expect(canAiEditZone(doc, 'zz')).toBe(false);
  });
  it('add/remove/lock: 겹침·중복·누락 거부, 원본 불변', () => {
    const r1 = addZone(undefined, z('a', 0, 10), 50);
    expect(r1.ok).toBe(true);
    const doc = (r1 as { ok: true; doc: DocZones }).doc;
    expect(addZone(doc, z('b', 5, 15), 50)).toEqual({ ok: false, reason: 'overlap' });
    expect(addZone(doc, z('a', 20, 30), 50)).toEqual({ ok: false, reason: 'duplicate' });
    expect(addZone(doc, z('b', 20, 60), 50)).toEqual({ ok: false, reason: 'invalid' });
    const r2 = addZone(doc, z('b', 10, 20), 50);
    expect(r2.ok && r2.doc?.zones.map((x) => x.id)).toEqual(['a', 'b']);
    expect(doc.zones.length).toBe(1);
    const l = setZoneLocked(doc, 'a', true);
    expect(l.ok && l.doc?.zones[0].locked).toBe(true);
    const u = setZoneLocked(l.ok ? l.doc : undefined, 'a', false);
    expect(u.ok && 'locked' in (u.doc!.zones[0])).toBe(false);
    expect(removeZone(doc, 'zz')).toEqual({ ok: false, reason: 'missing' });
    expect(removeZone(doc, 'a')).toEqual({ ok: true, doc: undefined });
  });
  it('rebaseZones: 앞 삽입 이동, 안쪽 삽입 확장, 경계 삽입은 밖, 겹친 삭제는 축소, 전부 삭제면 버림', () => {
    const doc = parseZones({ version: 1, zones: [z('a', 10, 20), z('b', 30, 40)] }, 100)!;
    expect(rebaseZones(doc, { start: 0, end: 0 }, 3)?.zones.map((x) => x.range)).toEqual([{ start: 13, end: 23 }, { start: 33, end: 43 }]);
    expect(rebaseZones(doc, { start: 15, end: 15 }, 2)?.zones.map((x) => x.range)).toEqual([{ start: 10, end: 22 }, { start: 32, end: 42 }]);
    expect(rebaseZones(doc, { start: 10, end: 10 }, 2)?.zones[0].range).toEqual({ start: 12, end: 22 });
    expect(rebaseZones(doc, { start: 20, end: 20 }, 2)?.zones[0].range).toEqual({ start: 10, end: 20 });
    expect(rebaseZones(doc, { start: 15, end: 35 }, 0)?.zones.map((x) => x.range)).toEqual([{ start: 10, end: 15 }, { start: 15, end: 20 }]);
    expect(rebaseZones(doc, { start: 5, end: 25 }, 1)?.zones.map((x) => x.id)).toEqual(['b']);
    expect(rebaseZones(doc, { start: 0, end: 50 }, 0)).toBeUndefined();
  });
  it('경계: isPro·게이트·저장소·네트워크 참조 0, 대시 0', () => {
    const src = readFileSync('src/lib/zones.ts', 'utf8');
    for (const bad of ['isPro', 'resolveFeatureGate', 'localStorage', 'indexedDB', 'fetch(', 'document.', '\u2014', '\u2013']) expect(src.includes(bad)).toBe(false);
  });
});
