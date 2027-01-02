import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/ui/styles.css', 'utf8');
const block = (sel: string) => {
  const i = css.indexOf(`${sel} {`);
  return i < 0 ? '' : css.slice(i, css.indexOf('}', i));
};

describe('0173 landing editor-frame density pass (1188 §3)', () => {
  it('wraps the real engine PNG in a hairline editor frame with an empty chrome bar', () => {
    expect(block('.rp-landing-preview')).toContain('border: 1px solid var(--rule);');
    expect(block('.rp-landing-preview::before')).toContain('content: "";');
    expect(block('.rp-landing-preview img')).toContain('border: 1px solid var(--rule);');
  });
  it('keeps palette tokens only, no shadow, no gradient', () => {
    expect(css).not.toMatch(/box-shadow\s*:|linear-gradient|radial-gradient/i);
    expect(block('.rp-landing-preview')).not.toMatch(/#[0-9a-f]{3,6}/i);
  });
  it('tightens headline scale and tracking', () => {
    expect(block('.rp-landing-hero h1')).toContain('letter-spacing: -0.035em;');
    expect(block('.rp-landing-hero h1')).toContain('text-wrap: balance;');
  });
});
