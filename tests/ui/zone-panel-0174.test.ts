import { describe, it, expect } from 'vitest';
import { createZoneController, zoneRowText, ZONE_MESSAGES } from '../../src/ui/zone-panel';

const ids = () => { let i = 0; return () => `t${++i}`; };

describe('1191 기둥1: ZoneController.toggleAiEdit/aiGuard (F-15 실배선)', () => {
  it('기본 false: 새 구역은 AI 편집 불허, aiGuard가 막는다', () => {
    const c = createZoneController(undefined, ids());
    c.add({ start: 10, end: 20 }, 100);
    expect(c.aiGuard({ start: 12, end: 14 })).toBe(ZONE_MESSAGES.AI_BLOCKED);
  });

  it('toggleAiEdit 켜면 구역 안 편집만 허용, 밖으로 걸치면 여전히 차단', () => {
    const c = createZoneController(undefined, ids());
    c.add({ start: 10, end: 20 }, 100);
    expect(c.toggleAiEdit('t1')).toBe(ZONE_MESSAGES.AI_ON);
    expect(c.aiGuard({ start: 12, end: 14 })).toBeNull();
    expect(c.aiGuard({ start: 5, end: 14 })).toBe(ZONE_MESSAGES.AI_BLOCKED);
    expect(c.toggleAiEdit('t1')).toBe(ZONE_MESSAGES.AI_OFF);
    expect(c.aiGuard({ start: 12, end: 14 })).toBe(ZONE_MESSAGES.AI_BLOCKED);
  });

  it('잠금 중에는 AI 편집도 항상 차단(사람 guard와 독립적으로 동작)', () => {
    const c = createZoneController(undefined, ids());
    c.add({ start: 10, end: 20 }, 100);
    c.toggleAiEdit('t1');
    c.toggleLock('t1');
    expect(c.aiGuard({ start: 12, end: 14 })).toBe(ZONE_MESSAGES.AI_BLOCKED);
    expect(c.guard({ start: 12, end: 14 })).toBe(ZONE_MESSAGES.BLOCKED);
  });

  it('toggleAiEdit: 없는 id는 missing', () => {
    const c = createZoneController(undefined, ids());
    expect(c.toggleAiEdit('zz')).toBe(ZONE_MESSAGES.MISSING);
  });

  it('zoneRowText: AI 편집 허용 표시, 잠긴 구역은 AI 표시 생략(canAiEditZone과 일치)', () => {
    const c = createZoneController(undefined, ids());
    c.add({ start: 10, end: 20 }, 100);
    c.toggleAiEdit('t1');
    expect(zoneRowText(c.rows()[0])).toContain('AI 편집 허용');
    c.toggleLock('t1');
    expect(zoneRowText(c.rows()[0])).not.toContain('AI 편집 허용');
  });
});
