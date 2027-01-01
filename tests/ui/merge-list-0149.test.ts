import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../src/ui/merge-panel.ts', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../src/ui/styles.css', import.meta.url), 'utf8');

describe('0149 merge list shows each number once and no header top line (OBS-1056-1·2)', () => {
  it('ol uses rp-history-list (list-style none), not the bordered rp-history panel class', () => {
    expect(src).toContain("list.className = 'rp-history-list rp-merge-list';");
    expect(src).not.toContain("list.className = 'rp-history';");
    expect(src).toContain('span.textContent = `${i + 1}. ${d.name}`;');
    expect(css).toMatch(/\.rp-history-list \{[^}]*list-style: none/);
    expect(css).toMatch(/\.rp-history-list li \{[^}]*gap: 6px/);
  });
  it('merge list rule sits before the 0117 block and adds no border', () => {
    const at = css.indexOf('.rp-merge-list {');
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(css.indexOf('/* 0117:'));
    const rule = css.slice(at, css.indexOf('}', at));
    expect(rule).not.toMatch(/border/);
  });
});
