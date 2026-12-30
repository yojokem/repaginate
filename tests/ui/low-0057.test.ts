import { describe, it, expect } from 'vitest';
import { THEME_KEY, createThemeController, type DocumentLike, type StorageEventLike } from '../../src/lib/theme';

// 0057: LOW-560-3 (560-Muse) onStorage가 모드 불변이면 sync를 건너뛰어 외부 변경을 복구하지 못하던 문제
class El {
  attrs = new Map<string, string>();
  setAttribute(n: string, v: string) { this.attrs.set(n, v); }
  removeAttribute(n: string) { this.attrs.delete(n); }
  getAttribute(n: string) { return this.attrs.get(n) ?? null; }
}
const setup = (saved: string | null) => {
  const data = new Map<string, string>();
  if (saved !== null) data.set(THEME_KEY, saved);
  const root = new El();
  const doc: DocumentLike = { documentElement: root, querySelectorAll: () => [] };
  let fn: ((e: StorageEventLike) => void) | null = null;
  const events = { addEventListener: (_t: 'storage', f: (e: StorageEventLike) => void) => { fn = f; }, removeEventListener: () => { fn = null; } };
  const writes: string[] = [];
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { writes.push(v); data.set(k, v); } };
  const t = createThemeController({ doc, storage, media: { matches: false }, events });
  let notified = 0;
  t.subscribe(() => { notified++; });
  notified = 0;
  return { t, data, root, writes, fire: (key: string | null) => fn?.({ key }), notified: () => notified };
};

describe('LOW-560-3 storage 이벤트: 모드 불변이어도 DOM 자가 복구', () => {
  it('수동 다크에서 외부가 data-theme를 지워도 같은 값 이벤트로 다시 dark, 저장·통지 0', () => {
    const e = setup('dark');
    e.root.removeAttribute('data-theme');
    e.fire(THEME_KEY);
    expect(e.t.mode()).toBe('dark');
    expect(e.root.getAttribute('data-theme')).toBe('dark');
    expect(e.writes).toHaveLength(0);
    expect(e.notified()).toBe(0);
  });
  it('시스템 모드에서 외부가 data-theme를 붙여도 clear 이벤트(key null)로 다시 제거', () => {
    const e = setup(null);
    e.root.setAttribute('data-theme', 'light');
    e.fire(null);
    expect(e.t.mode()).toBe('system');
    expect(e.root.getAttribute('data-theme')).toBeNull();
    expect(e.notified()).toBe(0);
  });
  it('다른 키 이벤트는 여전히 무시(DOM 무변경)', () => {
    const e = setup('dark');
    e.root.setAttribute('data-theme', 'light');
    e.fire('other-key');
    expect(e.root.getAttribute('data-theme')).toBe('light');
  });
  it('모드가 바뀌면 기존대로 따라가고 통지 1회', () => {
    const e = setup('dark');
    e.data.set(THEME_KEY, 'light');
    e.fire(THEME_KEY);
    expect(e.t.mode()).toBe('light');
    expect(e.root.getAttribute('data-theme')).toBe('light');
    expect(e.notified()).toBe(1);
    expect(e.writes).toHaveLength(0);
  });
});
