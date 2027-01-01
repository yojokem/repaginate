import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createThemeToggle } from '../../src/ui/theme-toggle';
import type { ThemeController, ThemeMode, ResolvedTheme } from '../../src/lib/theme';

// 0132: 같은 모드로 다시 통지되면(시스템 모드 + OS 다크 전환) 아이콘·라벨을 다시 만들지 않는다. 모드가 바뀌면 그대로 갱신. 무료 · 게이트 0 · 저장 0.
class N {
  children: N[] = [];
  attrs: Record<string, string> = {};
  dataset: Record<string, string> = {};
  title = '';
  type = '';
  className = '';
  replaced = 0;
  constructor(public tag: string) {}
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  appendChild(n: N) { this.children.push(n); return n; }
  replaceChildren(...n: N[]) { this.children = n; this.replaced++; }
  addEventListener() {}
  removeEventListener() {}
}
const doc = { createElement: (t: string) => new N(t), createElementNS: (_ns: string, t: string) => new N(t) };
const g = globalThis as { document?: unknown };
let prev: unknown;
beforeAll(() => { prev = g.document; g.document = doc; });
afterAll(() => { g.document = prev; });

function fakeController(start: ThemeMode) {
  let mode = start;
  const subs = new Set<(m: ThemeMode, r: ResolvedTheme) => void>();
  const emit = (r: ResolvedTheme) => { for (const fn of subs) fn(mode, r); };
  const ctl = {
    mode: () => mode,
    cycle: () => mode,
    set: (m: ThemeMode) => { mode = m; emit('light'); },
    subscribe: (fn: (m: ThemeMode, r: ResolvedTheme) => void) => { subs.add(fn); fn(mode, 'light'); return () => { subs.delete(fn); }; },
    dispose: () => {},
  } as unknown as ThemeController;
  return { ctl, emit };
}

describe('0132 theme toggle skips re-render on same mode', () => {
  it('keeps icon when only the resolved theme changes', () => {
    const { ctl, emit } = fakeController('system');
    const t = createThemeToggle(ctl);
    const el = t.el as unknown as N;
    expect(el.replaced).toBe(1);
    const icon = el.children[0];
    emit('dark');
    emit('light');
    expect(el.replaced).toBe(1);
    expect(el.children[0]).toBe(icon);
    expect(el.dataset.themeMode).toBe('system');
    t.dispose();
  });

  it('still re-renders when the mode changes', () => {
    const { ctl } = fakeController('system');
    const t = createThemeToggle(ctl);
    const el = t.el as unknown as N;
    ctl.set('dark');
    expect(el.replaced).toBe(2);
    expect(el.dataset.themeMode).toBe('dark');
    expect(el.attrs['aria-label']).toContain('다크');
    t.dispose();
  });
});
