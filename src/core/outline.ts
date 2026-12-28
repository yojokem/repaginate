// 314-피클 §3-① #5 · 298-클로드 #5 · 299 요약 카드 — 아웃라인 추출 (순수 함수, 의존성 0, DOM 무접촉).
// 규칙: ① ATX 제목(# ~ ######)만, 코드 펜스(``` / ~~~) 안은 무시 ② 제목 텍스트의 인라인 마크업 최소 제거
// ③ id(slug)는 문서 안에서 유일 ④ HTML 출력 시 & < > " ' 5종 이스케이프(XSS).

export interface OutlineItem {
  level: number; // 1..6
  text: string; // 인라인 마크업 제거 후 평문
  id: string; // 문서 내 유일 slug
  line: number; // 0-based 원문 줄 번호
}

const FENCE_LINE = /^\s{0,3}(`{3,}|~{3,})/;
const ATX = /^\s{0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;

const ESC = /\\([!-\/:-@[-`{-~])/g; // CommonMark 백슬래시 이스케이프 (ASCII 구두점)
const ESC_BASE = 0xe000; // 사용자 영역 문자로 잠시 보호했다가 복원
const MAX_HEADING = 512; // 325 LOW-325-3: 제목 원문 처리 상한(65,536 B 안 수 초 정지 방지)

function plainOutsideCode(s: string): string {
  return s
    .replace(ESC, (_, c: string) => String.fromCharCode(ESC_BASE + c.charCodeAt(0)))
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(\*|_)(.+?)\1/g, '$2')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/<[^>]*>/g, '')
    .replace(/[\ue000-\ue07f]/g, (c) => String.fromCharCode(c.charCodeAt(0) - ESC_BASE));
}

/** 인라인 코드 내용은 글자 그대로 두고(태그처럼 보여도 텍스트), 나머지만 마크업 제거. */
function plainText(s: string): string {
  let res = '';
  let last = 0;
  for (const m of s.matchAll(/(`+)([\s\S]*?)\1/g)) {
    res += plainOutsideCode(s.slice(last, m.index)) + m[2];
    last = (m.index ?? 0) + m[0].length;
  }
  return (res + plainOutsideCode(s.slice(last))).replace(/\s+/g, ' ').trim();
}

function slugBase(text: string): string {
  const s = text
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
  return s || 'section';
}

/** Markdown에서 제목 목록을 뽑는다. 멱등·결정적. */
export function extractOutline(markdown: string, maxLevel = 6): OutlineItem[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const used = new Set<string>();
  const next = new Map<string, number>();
  const out: OutlineItem[] = [];
  let fence: string | null = null;
  lines.forEach((line, i) => {
    const f = line.match(FENCE_LINE);
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && line.trim() === f[1]) fence = null;
      return;
    }
    if (f) {
      fence = f[1];
      return;
    }
    const m = line.match(ATX);
    if (!m) return;
    const level = m[1].length;
    if (level > maxLevel) return;
    const raw = (m[2] ?? '').slice(0, MAX_HEADING);
    if (/^#+$/.test(raw)) return; // 325 LOW-325-4: '# ###' = 닫는 # 만 있는 빈 제목
    const text = plainText(raw);
    if (!text) return;
    // 325 MED-325-1: 후보 id가 이미 쓰였으면 숫자를 올려 재시도(GitHub slugger 방식).
    const base = slugBase(text);
    let n = next.get(base) ?? 0;
    let id = n === 0 ? base : `${base}-${n}`;
    while (used.has(id)) id = `${base}-${++n}`;
    next.set(base, n + 1);
    used.add(id);
    out.push({ level, text, id, line: i });
  });
  return out;
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 목차 HTML(중첩 ul). 모든 텍스트·id는 이스케이프. 빈 목록이면 ''. */
export function outlineToHtml(items: OutlineItem[]): string {
  if (items.length === 0) return '';
  const min = Math.min(...items.map((x) => x.level));
  let html = '';
  let depth = 0;
  for (const it of items) {
    // 325 LOW-325-2: 단계 건너뛰기 시 ul 바로 아래 ul 금지 → 깊이는 직전 +1까지만.
    const d = Math.min(it.level - min + 1, depth + 1);
    if (d > depth) {
      while (depth < d) {
        html += '<ul>';
        depth++;
      }
    } else {
      html += '</li>';
      while (depth > d) {
        html += '</ul></li>';
        depth--;
      }
    }
    html += `<li><a href="#${escapeHtml(encodeURIComponent(it.id))}">${escapeHtml(it.text)}</a>`;
  }
  html += '</li>';
  while (depth > 1) {
    html += '</ul></li>';
    depth--;
  }
  return html + '</ul>';
}
