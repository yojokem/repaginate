import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FONT_RANGES, missingGlyphNotice, missingGlyphs } from '../../src/lib/font-coverage';

describe('0195 · PDF 글꼴에 없는 글자 안내', () => {
  it('범위가 글꼴 빌드 스크립트와 같다', () => {
    const py = readFileSync('scripts/fonts/build-subset.py', 'utf8');
    const block = py.slice(py.indexOf('UNICODES = ('), py.indexOf('# RFN'));
    const want = [...block.matchAll(/U\+([0-9A-F]+)(?:-([0-9A-F]+))?/g)].map((m) => [parseInt(m[1], 16), parseInt(m[2] ?? m[1], 16)]);
    expect(want.length).toBeGreaterThan(20);
    expect(FONT_RANGES.map((r) => [...r])).toEqual(want);
  });

  // 기대값은 2027-01-02 repaginate.app/app 에서 같은 글을 조판해 PDF에서 네모로 나온 글자다.
  it('라이브 PDF에서 네모로 나온 글자와 같다', () => {
    const live = '본문 é € → ★ 😀 — “따옴표” … ½ α ∑ ✓ ① ㎡ ㈜ © ® ™ ² ℃ 、。「」 ｱ Ａ';
    expect(missingGlyphs(live)).toEqual(['é', '€', '★', '😀', '½', 'α', '∑', '✓', '㈜', '©', '®', '™', '²', 'ｱ', 'Ａ']);
    expect(missingGlyphs('ひらがな 漢字')).toEqual(['ひ', 'ら', 'が', 'な', '漢', '字']);
  });

  it('보통 한국어 글·보이지 않는 문자·풀어 쓴 한글에는 알리지 않는다', () => {
    for (const t of ['', '# 제목\n\n- **굵게** `code` | 표 |\r\n\t탭', '폭\u200b없는\ufeff문자\u00a0공백\u3000', '한글'.normalize('NFD')]) expect(missingGlyphNotice(t)).toBeNull();
  });

  it('앞 5자만 보이고 나머지는 수로 알린다', () => {
    expect(missingGlyphNotice('★★')).toBe('PDF에서 네모로 나오는 글자가 있어요: ★');
    expect(missingGlyphNotice('漢字東京都大')).toBe('PDF에서 네모로 나오는 글자가 있어요: 漢 字 東 京 都 외 1자');
  });

  it('앱: 저장할 PDF가 생길 때 안내 자리에 넣는다', () => {
    const app = readFileSync('src/ui/app.ts', 'utf8');
    expect(app).toMatch(/if \(pdf\) \{[\s\S]*?missingGlyphNotice\(textarea\.value\)[\s\S]*?\} else \{/);
  });
});
