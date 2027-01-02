// 0195 (축7 · 1259 기술 점검): PDF 글꼴에 없는 글자를 미리 알린다. 없는 글자는 조판이 성공해도 PDF에서 빈 네모로 찍힌다.
// 범위는 scripts/fonts/build-subset.py의 UNICODES와 같아야 한다(tests/lib/font-coverage-0195.test.ts가 대조). 글꼴을 넓히면 여기도 함께 넓힌다.
export const FONT_RANGES: ReadonlyArray<readonly [from: number, to: number]> = [
  [0x20, 0x7e], [0xa0, 0xa0], [0xb0, 0xb1], [0xb7, 0xb7], [0xd7, 0xd7], [0xf7, 0xf7],
  [0x2010, 0x2027], [0x2030, 0x2030], [0x2032, 0x2033], [0x203b, 0x203b], [0x20a9, 0x20a9],
  [0x2103, 0x2103], [0x2116, 0x2116], [0x2190, 0x2193], [0x2460, 0x2473],
  [0x25a0, 0x25a1], [0x25b2, 0x25b2], [0x25b6, 0x25b6], [0x25cb, 0x25cb], [0x25cf, 0x25cf],
  [0x3000, 0x3002], [0x3008, 0x3011], [0x3131, 0x318e], [0x33a1, 0x33a1],
  [0xac00, 0xd7a3], [0xff08, 0xff09], [0xff5e, 0xff5e],
];
/** 제어 문자·보이지 않는 서식 문자·결합 표시·공백은 네모로 세지 않는다 */
const INVISIBLE = /[\p{C}\p{M}\p{Z}]/u;

/** 글꼴에 없는 글자를 처음 나온 순서로, 겹치지 않게 돌려준다. 한 번 훑는다. */
export function missingGlyphs(text: string): string[] {
  const seen = new Set<string>();
  for (const ch of text.normalize('NFC')) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp < 0x7f || (cp >= 0xac00 && cp <= 0xd7a3) || seen.has(ch)) continue;
    if (FONT_RANGES.some(([a, b]) => cp >= a && cp <= b) || INVISIBLE.test(ch)) continue;
    seen.add(ch);
  }
  return [...seen];
}

const SHOWN = 5;
/** 저장 안내 자리에 넣을 한 줄. 문제가 없으면 null. */
export function missingGlyphNotice(text: string): string | null {
  const miss = missingGlyphs(text);
  if (miss.length === 0) return null;
  const rest = miss.length - SHOWN;
  return `PDF에서 네모로 나오는 글자가 있어요: ${miss.slice(0, SHOWN).join(' ')}${rest > 0 ? ` 외 ${rest}자` : ''}`;
}
