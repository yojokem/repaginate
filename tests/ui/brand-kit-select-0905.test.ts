import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { keepSelectedKitId } from '../../src/ui/brand-kit-panel';

describe('905 brand kit panel keeps the selected kit after refresh', () => {
  it('rename keeps the chosen id, removed id falls back to the first, empty list to empty', () => {
    expect(keepSelectedKitId('b', ['a', 'b'])).toBe('b');
    expect(keepSelectedKitId('b', ['a', 'b', 'c'])).toBe('b');
    expect(keepSelectedKitId('x', ['a', 'b'])).toBe('a');
    expect(keepSelectedKitId('', [])).toBe('');
  });
  it('refresh restores select.value after replaceChildren', () => {
    const src = readFileSync('src/ui/brand-kit-panel.ts', 'utf8');
    const body = src.slice(src.indexOf('async function refresh()'), src.indexOf('const report ='));
    expect(body.indexOf('const prev = select.value')).toBeLessThan(body.indexOf('select.replaceChildren('));
    expect(body.indexOf('select.value = keepSelectedKitId(prev')).toBeGreaterThan(body.indexOf('select.replaceChildren('));
  });
});
