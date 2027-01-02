import { describe, it, expect } from 'vitest';
import { parseZones, canAiEditZone, isAiEditAllowed, setZoneAiEdit, zoneMode, type DocZones } from '../../src/lib/zones';

const z = (id: string, start: number, end: number, extra: Record<string, unknown> = {}) => ({ id, kind: 'block', range: { start, end }, ...extra });

describe('1191 기둥1: canAiEditZone 실배선(isAiEditAllowed) · setZoneAiEdit · zoneMode', () => {
  it('isAiEditAllowed: Zone 없는 문서는 항상 false(기본 차단)', () => {
    expect(isAiEditAllowed(undefined, { start: 0, end: 5 })).toBe(false);
  });

  it('isAiEditAllowed: 구역 밖 편집은 false, aiEdit 미설정 구역도 false', () => {
    const doc = parseZones({ version: 1, zones: [z('a', 10, 20)] }, 100)!;
    expect(isAiEditAllowed(doc, { start: 12, end: 15 })).toBe(false); // aiEdit 미설정
    expect(isAiEditAllowed(doc, { start: 30, end: 35 })).toBe(false); // 구역 밖
  });

  it('isAiEditAllowed: aiEdit=true·잠금 아닌 구역 안쪽 편집만 true, 구역 밖으로 걸치면 false', () => {
    const doc = parseZones({ version: 1, zones: [z('a', 10, 20, { aiEdit: true })] }, 100)!;
    expect(isAiEditAllowed(doc, { start: 12, end: 15 })).toBe(true);
    expect(isAiEditAllowed(doc, { start: 10, end: 20 })).toBe(true); // 경계 포함 전체
    expect(isAiEditAllowed(doc, { start: 5, end: 15 })).toBe(false); // 구역 밖으로 걸침
    expect(isAiEditAllowed(doc, { start: 15, end: 15 })).toBe(true); // 삽입(구역 안)
  });

  it('isAiEditAllowed: locked이면 aiEdit=true라도 항상 false(canAiEditZone과 일치)', () => {
    const doc = parseZones({ version: 1, zones: [z('a', 10, 20, { aiEdit: true, locked: true })] }, 100)!;
    expect(canAiEditZone(doc, 'a')).toBe(false);
    expect(isAiEditAllowed(doc, { start: 12, end: 15 })).toBe(false);
  });

  it('setZoneAiEdit: 켜고 끄기, 없는 id는 missing', () => {
    const doc = parseZones({ version: 1, zones: [z('a', 10, 20)] }, 100)!;
    const on = setZoneAiEdit(doc, 'a', true);
    expect(on.ok && on.doc?.zones[0].aiEdit).toBe(true);
    const off = setZoneAiEdit(on.ok ? on.doc : doc, 'a', false);
    expect(off.ok && off.doc?.zones[0].aiEdit).toBeUndefined();
    const missing = setZoneAiEdit(doc, 'zz', true);
    expect(missing).toEqual({ ok: false, reason: 'missing' });
  });

  it('zoneMode: locked 우선, 그다음 ai-only, 나머지 free', () => {
    expect(zoneMode(z('a', 0, 1, { locked: true, aiEdit: true }) as DocZones['zones'][number])).toBe('locked');
    expect(zoneMode(z('a', 0, 1, { aiEdit: true }) as DocZones['zones'][number])).toBe('ai-only');
    expect(zoneMode(z('a', 0, 1) as DocZones['zones'][number])).toBe('free');
  });
});
