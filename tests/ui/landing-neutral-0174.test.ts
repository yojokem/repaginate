import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { EDITORIAL_TOKENS } from '../../src/ui/landing';

const css = readFileSync('src/ui/styles.css', 'utf8');
const block = (sel: string) => {
  const i = css.indexOf(`${sel} {`);
  return i < 0 ? '' : css.slice(i, css.indexOf('}', i));
};

describe('0174 high-contrast neutral palette + chrome tab + /app tone (1191 §2-1)', () => {
  it('swaps the old editorial hex out of the UI tokens, light and dark pairs stay in sync', () => {
    expect(css).not.toMatch(/#FAF8F3|#1A1916|#5C574F|#7A2E2E|#141412|#A8A196|#C46A5A/i);
    for (const v of Object.values(EDITORIAL_TOKENS.light)) expect(css).toContain(v);
    for (const v of Object.values(EDITORIAL_TOKENS.dark)) expect(css).toContain(v);
  });
  it('adds one empty document tab to the hero chrome, no text, no shadow, no gradient', () => {
    expect(block('.rp-landing-preview::after')).toContain('content: "";');
    expect(block('.rp-landing-preview::after')).not.toMatch(/#[0-9a-f]{3,6}/i);
    expect(css).not.toMatch(/box-shadow\s*:|linear-gradient|radial-gradient/i);
  });
  it('matches /app toolbar buttons to the landing CTA radius', () => {
    expect(block('.rp-toolbar button')).toContain('border-radius: 6px;');
    expect(block('.rp-landing-cta')).toContain('border-radius: 6px;');
  });
});
