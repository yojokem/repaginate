// 352 §2-1 ② 0013c · 353-Muse §3 — 0001~0004(노션 클리너·아웃라인) UI 어댑터. 순수 연결층.
// 규칙: ① 표시 문구는 사용자 대면 문구만(312) ② Rescue Badge는 실제 처리 건수만, 0건이면 null(310·311)
// ③ DOM 출력은 textContent·escapeHtml 경유만(innerHTML에 원문 직접 삽입 0) ④ app.ts 미연결(연결은 다음 단계).
import { cleanNotionMarkdown, countPasteFixes, type NotionFix } from '../lib/notion-clean';
import { extractOutline, outlineToHtml, type OutlineItem } from '../core/outline';

const FIX_ORDER: readonly NotionFix[] = ['callout', 'details', 'notion_id'];
const FIX_LABEL: Record<NotionFix, string> = {
  callout: '콜아웃',
  details: '토글',
  notion_id: '링크 주소',
};

export const RESCUE_BADGE_TITLE = '노션 붙여넣기 정리 완료';
export const OUTLINE_CAPTION = '제목을 자동으로 모읍니다';

export interface RescueBadgeView {
  total: number;
  parts: { kind: NotionFix; count: number; label: string }[];
  title: string;
  detail: string; // 예: "콜아웃 2건 · 토글 1건 · 링크 주소 3건을 다듬었습니다"
}

export interface PasteCleanView {
  markdown: string;
  badge: RescueBadgeView | null;
}

/** 붙여넣은 조각만 정리한다(편집기 전체 재정리 0). 0건이면 badge null, markdown은 입력과 같다. */
export function cleanPastedText(pasted: string): PasteCleanView {
  const res = cleanNotionMarkdown(pasted);
  const total = countPasteFixes(res);
  if (total <= 0) return { markdown: pasted, badge: null };
  const parts = FIX_ORDER.filter((k) => res.fixes[k] > 0).map((k) => ({
    kind: k,
    count: res.fixes[k],
    label: FIX_LABEL[k],
  }));
  const detail = parts.map((p) => `${p.label} ${p.count}건`).join(' · ') + '을 다듬었습니다';
  return { markdown: res.markdown, badge: { total, parts, title: RESCUE_BADGE_TITLE, detail } };
}

export interface OutlinePanelView {
  items: OutlineItem[];
  html: string; // outlineToHtml 결과(이스케이프 완료). 빈 목록이면 ''
  empty: boolean;
  caption: string;
}

/** 편집기 본문 → 목차 패널 뷰모델. maxLevel 기본 3(353 시안 H1~H3). */
export function buildOutlinePanel(markdown: string, maxLevel = 3): OutlinePanelView {
  const items = extractOutline(markdown, maxLevel);
  return { items, html: outlineToHtml(items), empty: items.length === 0, caption: OUTLINE_CAPTION };
}

/**
 * 0013h LOW-386-2: 목차 링크는 PDF iframe 안으로 이동할 수 없으므로 편집기 해당 제목 줄로 이동한다.
 * href "#<id>" → items에서 같은 id를 찾아 그 줄의 시작·끝 문자 위치를 돌려준다. 없으면 null.
 * 줄 번호는 extractOutline과 같은 규칙(\r\n·\r → \n)으로 센다. textarea.value는 이미 \n이다.
 */
export function outlineJumpRange(
  markdown: string,
  items: readonly OutlineItem[],
  href: string,
): { start: number; end: number } | null {
  if (!href.startsWith('#')) return null;
  let id: string;
  try {
    id = decodeURIComponent(href.slice(1));
  } catch {
    return null;
  }
  const item = items.find((x) => x.id === id);
  if (!item) return null;
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  if (item.line < 0 || item.line >= lines.length) return null;
  let start = 0;
  for (let i = 0; i < item.line; i++) start += lines[i].length + 1;
  return { start, end: start + lines[item.line].length };
}

/** DOM 최소 인터페이스(테스트용 가짜 문서 허용). */
export interface MiniElement {
  className: string;
  textContent: string | null;
  setAttribute(name: string, value: string): void;
  appendChild(child: MiniElement): unknown;
}
export interface MiniDocument {
  createElement(tag: string): MiniElement;
}

/** Rescue Badge 요소. badge가 null이면 null(미표시). 문구는 textContent로만 넣는다. */
export function renderRescueBadge(doc: MiniDocument, badge: RescueBadgeView | null): MiniElement | null {
  if (!badge || badge.total <= 0) return null;
  const root = doc.createElement('div');
  root.className = 'rescue-badge';
  root.setAttribute('role', 'status');
  const t = doc.createElement('strong');
  t.textContent = badge.title;
  const d = doc.createElement('span');
  d.textContent = badge.detail;
  root.appendChild(t);
  root.appendChild(d);
  return root;
}
