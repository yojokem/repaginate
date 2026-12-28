// 314-피클 §3 ④ · 299-클로드 "한 장 요약 카드" PDF 프리셋 — 순수 함수, 의존성 0, UI 미연결.
// 입력 Markdown → extractOutline() → A4 1쪽 Typst 원문. 제목 텍스트는 모두 Typst 문자열 리터럴(#"…")로만
// 출력하므로 마크업·함수 호출로 해석되지 않는다(#import·=·1.·[ ] 등 주입 차단).
import { extractOutline, type OutlineItem } from './outline';
import { PRESET_FONTS } from '../templates/presets';

export const CARD_MAX_ITEMS = 24; // 1쪽 상한(2단 기준 실측 전 잠정값)
export const CARD_MAX_CHARS = 120; // 항목당 코드 포인트 상한
export const CARD_TWO_COL_FROM = 15; // 이 개수 이상이면 2단
export const CARD_FALLBACK_TITLE = '요약';

export interface SummaryCard {
  title: string;
  items: OutlineItem[]; // 카드에 실린 항목(제목 항목 제외, 상한 적용 후)
  truncated: boolean; // 상한 초과로 잘린 항목이 있으면 true
  typst: string;
}

/** Typst 문자열 리터럴로 안전 변환: \ " 와 제어 문자만 처리. */
export function typstString(s: string): string {
  const body = s
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ''); // 342 LOW-342-4: 양방향 제어 문자 제거
  return `"${body}"`;
}

function clip(s: string): string {
  const cps = Array.from(s);
  return cps.length > CARD_MAX_CHARS ? cps.slice(0, CARD_MAX_CHARS - 1).join('') + '…' : s;
}

export function buildSummaryCard(markdown: string, isPro = false): SummaryCard {
  const all = extractOutline(markdown, 3);
  const titleIdx = all.findIndex((x) => x.level === 1);
  const title = clip(titleIdx >= 0 ? all[titleIdx].text : CARD_FALLBACK_TITLE);
  const rest = all.filter((_, i) => i !== titleIdx);
  const items = rest.slice(0, CARD_MAX_ITEMS);
  const truncated = rest.length > items.length;

  const min = items.length ? Math.min(...items.map((x) => x.level)) : 1;
  // 342 LOW-342-3: 깊이는 직전 항목 +1까지만(첫 항목은 0) → 부모 없는 들여쓰기 0. 둘째 이후 H1은 최상위 항목.
  let prev = -1;
  const lines = items.map((it) => {
    const d = Math.min(it.level - min, prev + 1);
    prev = d;
    return `${'  '.repeat(d)}- #${typstString(clip(it.text))}`;
  });
  if (truncated) lines.push(`- #${typstString(`… 외 ${rest.length - items.length}개`)}`);

  const footer = isPro
    ? 'none'
    : 'align(right, text(size: 6.5pt, fill: rgb("#94a3b8"))[Typeset with Repaginate])';
  const cols = items.length >= CARD_TWO_COL_FROM ? 2 : 1;
  const list = lines.length ? (cols === 2 ? `#columns(2, gutter: 7mm)[\n${lines.join('\n')}\n]` : lines.join('\n')) : '';

  const typst = `#set page(paper: "a4", margin: 16mm, footer: ${footer})
#set text(lang: "ko", region: "KR", font: ("${PRESET_FONTS.sans}",), size: 10.5pt, fill: rgb("#1A1916"))
#set par(leading: 0.7em)
#set list(indent: 0.6em, spacing: 0.55em)
#text(size: 18pt, weight: "bold", ${typstString(title)})
#v(2mm)
#line(length: 100%, stroke: 0.5pt + rgb("#5C574F"))
#v(4mm)
${list}
`;
  return { title, items, truncated, typst };
}
