import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

const css = readFileSync('src/ui/styles.css', 'utf8');
const app = readFileSync('src/ui/app.ts', 'utf8');

describe('0042 LOW-545-2·545-3·546-1', () => {
  it('LOW-545-2: execCommand 성공 시 setRangeText로 다시 쓰지 않는다', () => {
    const block = app.slice(app.indexOf('const applyEdit'), app.indexOf('const runFormat'));
    expect(block).toMatch(/if \(!ok\) \{\s*textarea\.setRangeText/);
    expect(block).not.toMatch(/!ok \|\|/);
    expect(block).toContain('console.warn');
  });
  it('LOW-545-3: 도움말 막은 --rp-scrim, 라이트·다크 모두 어두운 값', () => {
    const help = css.slice(css.indexOf('.rp-help {'), css.indexOf('.rp-help[hidden]'));
    expect(help).toContain('background: var(--rp-scrim);');
    expect(help).not.toContain('--rp-text');
    const defs = [...css.matchAll(/--rp-scrim:\s*rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/g)];
    expect(defs).toHaveLength(4); // 0043: 미디어 라이트·다크 2 + 수동 data-theme 라이트·다크 2
    for (const d of defs) {
      expect(Math.max(+d[1], +d[2], +d[3])).toBeLessThanOrEqual(40);
      expect(+d[4]).toBeGreaterThan(0.3);
    }
  });
  it('LOW-546-1: helpShown은 visibility collapse도 순환에서 뺀다', () => {
    const fn = app.slice(app.indexOf('const helpShown'), app.indexOf('const helpFocusables'));
    expect(fn).toContain("cs.visibility === 'collapse'");
  });
});
