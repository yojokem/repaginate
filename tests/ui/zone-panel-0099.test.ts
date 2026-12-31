import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createZoneController, ZONE_MESSAGES } from '../../src/ui/zone-panel';

const ids = () => { let i = 0; return () => `t${++i}`; };

describe('0099 zone controller (free, no gate, not wired)', () => {
  it('add, overlap, lock guard, rebase, unlock, remove', () => {
    const c = createZoneController(undefined, ids());
    expect(c.add({ start: 5, end: 5 }, 100)).toBe(ZONE_MESSAGES.NO_SELECTION);
    expect(c.add({ start: 10, end: 20 }, 100)).toBe(ZONE_MESSAGES.ADDED);
    expect(c.add({ start: 15, end: 30 }, 100)).toBe(ZONE_MESSAGES.OVERLAP);
    expect(c.add({ start: 90, end: 120 }, 100)).toBe(ZONE_MESSAGES.INVALID);
    expect(c.guard({ start: 12, end: 14 })).toBeNull();
    expect(c.toggleLock('t1')).toBe(ZONE_MESSAGES.LOCKED);
    expect(c.guard({ start: 12, end: 14 })).toBe(ZONE_MESSAGES.BLOCKED);
    expect(c.guard({ start: 10, end: 10 })).toBeNull();
    c.applyEdit({ start: 0, end: 0 }, 3);
    expect(c.rows()[0].range).toEqual({ start: 13, end: 23 });
    expect(c.toggleLock('t1')).toBe(ZONE_MESSAGES.UNLOCKED);
    expect(c.guard({ start: 15, end: 16 })).toBeNull();
    expect(c.remove('nope')).toBe(ZONE_MESSAGES.MISSING);
    expect(c.remove('t1')).toBe(ZONE_MESSAGES.REMOVED);
    expect(c.doc()).toBeUndefined();
  });

  it('no zones means no edit block; source has no gate or network', () => {
    const c = createZoneController();
    expect(c.guard({ start: 0, end: 50 })).toBeNull();
    const src = readFileSync('src/ui/zone-panel.ts', 'utf8');
    expect(src).not.toMatch(/isPro|resolveFeatureGate|ENABLE_PRO_UI|fetch\(|localStorage|innerHTML/);
  });
});
