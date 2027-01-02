import { describe, it, expect } from 'vitest';
import { parseZones, setZoneStyle, duplicateZone, mergeZones, reorderZones, type DocZones } from '../../src/lib/zones';

const z = (id: string, start: number, end: number, extra: Record<string, unknown> = {}) => ({ id, kind: 'block', range: { start, end }, ...extra });

describe('1197 W2: 구역별 포맷 옵션(setZoneStyle, columns)', () => {
  it('2단/1단 + 여백 오버라이드 설정, 없는 id는 missing', () => {
    const doc = parseZones({ version: 1, zones: [z('a', 10, 20)] }, 100)!;
    const r = setZoneStyle(doc, 'a', { columns: 2, marginMm: 15 });
    expect(r.ok && r.doc?.zones[0].style).toEqual({ marginMm: 15, columns: 2 });
    expect(setZoneStyle(doc, 'zz', { columns: 1 })).toEqual({ ok: false, reason: 'missing' });
  });

  it('잘못된 columns 값(5)은 버려지고, 빈 style({})은 오버라이드 해제', () => {
    const doc = parseZones({ version: 1, zones: [z('a', 10, 20, { style: { columns: 1 } })] }, 100)!;
    const r1 = setZoneStyle(doc, 'a', { columns: 5 });
    expect(r1.ok && r1.doc?.zones[0].style).toBeUndefined();
    const doc2 = parseZones({ version: 1, zones: [z('a', 10, 20, { style: { columns: 2 } })] }, 100)!;
    const r2 = setZoneStyle(doc2, 'a', {});
    expect(r2.ok && r2.doc?.zones[0].style).toBeUndefined();
  });
});

describe('1197 W2: 구역 복제(duplicateZone)', () => {
  it('원본의 kind·style·locked·aiEdit를 그대로 새 범위에 복제', () => {
    const doc = parseZones({ version: 1, zones: [z('a', 10, 20, { kind: 'callout', label: 'L', style: { columns: 2 }, locked: true, aiEdit: true })] }, 100)!;
    const r = duplicateZone(doc, 'a', 'b', { start: 30, end: 40 }, 100);
    expect(r.ok).toBe(true);
    const copy = r.ok ? r.doc?.zones.find((x) => x.id === 'b') : undefined;
    expect(copy).toEqual({ id: 'b', kind: 'callout', range: { start: 30, end: 40 }, label: 'L', style: { columns: 2 }, locked: true, aiEdit: true });
    expect(r.ok && r.doc?.zones.find((x) => x.id === 'a')?.range).toEqual({ start: 10, end: 20 }); // 원본 그대로
  });

  it('없는 원본 id는 missing, 겹치는 새 범위는 overlap', () => {
    const doc = parseZones({ version: 1, zones: [z('a', 10, 20), z('c', 30, 40)] }, 100)!;
    expect(duplicateZone(doc, 'zz', 'b', { start: 50, end: 60 }, 100)).toEqual({ ok: false, reason: 'missing' });
    expect(duplicateZone(doc, 'a', 'b', { start: 35, end: 45 }, 100)).toEqual({ ok: false, reason: 'overlap' });
  });
});

describe('1197 W2: 구역 병합(mergeZones)', () => {
  it('두 구역의 범위를 포함하는 최소 구간으로 합치고, locked는 보수적으로 유지·aiEdit는 둘 다일 때만 유지', () => {
    const doc = parseZones({ version: 1, zones: [z('a', 10, 20, { aiEdit: true }), z('b', 25, 35, { locked: true, aiEdit: true })] }, 100)!;
    const r = mergeZones(doc, 'a', 'b');
    expect(r.ok).toBe(true);
    expect(r.ok && r.doc?.zones).toEqual([{ id: 'a', kind: 'block', range: { start: 10, end: 35 }, locked: true, aiEdit: true }]);
  });

  it('aiEdit는 한쪽만 true면 합친 결과는 false(보수적 AND)', () => {
    const doc = parseZones({ version: 1, zones: [z('a', 10, 20, { aiEdit: true }), z('b', 25, 35)] }, 100)!;
    const r = mergeZones(doc, 'a', 'b');
    expect(r.ok && r.doc?.zones[0].aiEdit).toBeUndefined();
  });

  it('합친 구간이 제3 구역과 겹치면 거부', () => {
    const doc = parseZones({ version: 1, zones: [z('a', 10, 20), z('b', 25, 35), z('c', 21, 24)] }, 100)!;
    expect(mergeZones(doc, 'a', 'b')).toEqual({ ok: false, reason: 'overlap' });
  });

  it('같은 id·없는 id는 거부', () => {
    const doc = parseZones({ version: 1, zones: [z('a', 10, 20)] }, 100)!;
    expect(mergeZones(doc, 'a', 'a')).toEqual({ ok: false, reason: 'invalid' });
    expect(mergeZones(doc, 'a', 'zz')).toEqual({ ok: false, reason: 'missing' });
  });
});

describe('1197 W2: 구역 재정렬(reorderZones) — 범위는 그대로, 설정만 맞바꿈', () => {
  it('두 구역의 kind·aiEdit 등 설정이 맞바뀌고 range·id는 자기 자리 유지', () => {
    const doc = parseZones({ version: 1, zones: [z('a', 10, 20, { kind: 'box', aiEdit: true }), z('b', 30, 40, { kind: 'aside' })] }, 100)!;
    const r = reorderZones(doc, 'a', 'b');
    expect(r.ok).toBe(true);
    const a2 = r.ok ? r.doc?.zones.find((x) => x.id === 'a') : undefined;
    const b2 = r.ok ? r.doc?.zones.find((x) => x.id === 'b') : undefined;
    expect(a2).toEqual({ id: 'a', kind: 'aside', range: { start: 10, end: 20 } });
    expect(b2).toEqual({ id: 'b', kind: 'box', aiEdit: true, range: { start: 30, end: 40 } });
  });

  it('같은 id·없는 id는 거부', () => {
    const doc = parseZones({ version: 1, zones: [z('a', 10, 20)] }, 100)!;
    expect(reorderZones(doc, 'a', 'a')).toEqual({ ok: false, reason: 'invalid' });
    expect(reorderZones(doc, 'a', 'zz')).toEqual({ ok: false, reason: 'missing' });
  });
});

describe('1197 W2: .rpage 직렬화 왕복 보존(JSON round-trip)', () => {
  it('구역 모드(locked/aiEdit)·포맷 옵션(columns 등)이 JSON 직렬화·역직렬화 뒤에도 그대로 보존된다', () => {
    const before = parseZones({ version: 1, zones: [
      z('a', 10, 20, { label: '표지', style: { marginMm: 15, fontPt: 11, columns: 2 }, locked: true }),
      z('b', 30, 40, { aiEdit: true, style: { columns: 1 } }),
    ] }, 100)!;
    const json = JSON.stringify(before);
    const after = parseZones(JSON.parse(json), 100);
    expect(after).toEqual(before);
  });

  it('모르는 키·잘못된 값은 왕복 과정에서 버려지고, 알려진 값은 그대로 남는다(하위 호환)', () => {
    const raw = { version: 1, zones: [{ id: 'a', kind: 'block', range: { start: 0, end: 10 }, style: { columns: 2, unknownField: 'x' }, futureFlag: true }] };
    const json = JSON.stringify(raw);
    const doc = parseZones(JSON.parse(json), 100);
    expect(doc).toEqual({ version: 1, zones: [{ id: 'a', kind: 'block', range: { start: 0, end: 10 }, style: { columns: 2 } }] });
  });
});
