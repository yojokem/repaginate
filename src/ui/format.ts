// 0037 v0.2 편집 보조 (530 §4-1 A·B·C · 529-Muse §2 · 531-Muse A-1~A-5).
// 네이티브 <textarea> 1개 모델 유지: 값 전체를 바꾸지 않고 [start, end) 구간 1개만 바꾸는 편집안을 돌려준다.
// 실제 반영은 app.ts applyEdit가 execCommand('insertText')로 해서 브라우저 실행 취소 1회로 되돌아간다.

export type FormatKind = 'heading' | 'bold' | 'italic' | 'list' | 'quote' | 'rule' | 'table' | 'footnote';

export interface FormatEdit {
  start: number;
  end: number;
  insert: string;
  selStart: number;
  selEnd: number;
}

export const FORMAT_ORDER: FormatKind[] = ['heading', 'bold', 'italic', 'list', 'quote', 'rule', 'table', 'footnote'];

/** 버튼 라벨·aria-label·단축키 (531 B-1~D-3: 조작 설명만, 미출시 기능·비교 문구 0) */
export const FORMAT_META: Record<FormatKind, { label: string; aria: string; key?: string }> = {
  heading: { label: '제목', aria: '제목 줄로 만들기' },
  bold: { label: '굵게', aria: '굵게', key: 'B' },
  italic: { label: '기울임', aria: '기울임', key: 'I' },
  list: { label: '목록', aria: '목록 줄로 만들기' },
  quote: { label: '인용', aria: '인용 줄로 만들기' },
  rule: { label: '구분선', aria: '구분선 넣기' },
  table: { label: '표 삽입', aria: '표 틀 넣기' },
  footnote: { label: '각주', aria: '각주 넣기' },
};

const WRAP: Partial<Record<FormatKind, { mark: string; placeholder: string }>> = {
  bold: { mark: '**', placeholder: '굵은 글씨' },
  italic: { mark: '*', placeholder: '기울임 글씨' },
};

const PREFIX: Partial<Record<FormatKind, { prefix: string; re: RegExp; placeholder: string }>> = {
  heading: { prefix: '## ', re: /^#{1,4}\s+/, placeholder: '제목' },
  list: { prefix: '- ', re: /^[-*+]\s+/, placeholder: '목록 항목' },
  quote: { prefix: '> ', re: /^>\s?/, placeholder: '인용문' },
};

export const TABLE_TEMPLATE = '| 항목 | 내용 |\n| --- | --- |\n| 셀 | 셀 |';
const RULE = '---';
export const FOOTNOTE_PLACEHOLDER = '각주 내용';

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(Math.max(v, lo), hi);
}

/** 앞뒤가 빈 줄로 떨어지도록 블록을 cursor에 넣는다. */
function blockEdit(value: string, at: number, block: string, selInBlock: [number, number]): FormatEdit {
  const before = at === 0 || value.slice(Math.max(0, at - 2), at) === '\n\n' ? '' : value[at - 1] === '\n' ? '\n' : '\n\n';
  const rest = value.slice(at);
  const after = rest === '' ? '\n' : rest.startsWith('\n\n') ? '' : rest.startsWith('\n') ? '\n' : '\n\n';
  const insert = before + block + after;
  const base = at + before.length;
  return { start: at, end: at, insert, selStart: base + selInBlock[0], selEnd: base + selInBlock[1] };
}

export function formatEdit(kind: FormatKind, value: string, selStart: number, selEnd: number): FormatEdit {
  let s = clamp(Math.min(selStart, selEnd), 0, value.length);
  let e = clamp(Math.max(selStart, selEnd), 0, value.length);

  const wrap = WRAP[kind];
  if (wrap) {
    const sel = value.slice(s, e);
    // 선택 끝의 공백·줄바꿈은 표식 밖에 둔다(`**글 **`는 강조로 안 읽힘).
    const trail = sel.length - sel.trimEnd().length;
    if (sel.trim() === '') {
      const insert = wrap.mark + wrap.placeholder + wrap.mark;
      return { start: s, end: e, insert, selStart: s + wrap.mark.length, selEnd: s + wrap.mark.length + wrap.placeholder.length };
    }
    // 0039 LOW-537-4: 앞 공백도 표식 밖에 둔다.
    const lead = sel.length - sel.trimStart().length;
    s += lead;
    e -= trail;
    const m = wrap.mark.length;
    const core = value.slice(s, e);
    // 0039 LOW-537-4: 이미 같은 표식이면 해제(토글). 기울임은 굵게(`**`)를 기울임으로 오인하지 않는다.
    const isBoldLike = (t: string) => t.startsWith('**') && !t.startsWith('***');
    const selfWrapped =
      core.length > 2 * m && core.startsWith(wrap.mark) && core.endsWith(wrap.mark) && !(kind === 'italic' && isBoldLike(core));
    if (selfWrapped) {
      const body = core.slice(m, core.length - m);
      return { start: s, end: e, insert: body, selStart: s, selEnd: s + body.length };
    }
    const around =
      s >= m &&
      value.slice(s - m, s) === wrap.mark &&
      value.slice(e, e + m) === wrap.mark &&
      !(kind === 'italic' && (value[s - 2] === '*' || value[e + 1] === '*'));
    if (around) {
      return { start: s - m, end: e + m, insert: core, selStart: s - m, selEnd: s - m + core.length };
    }
    const inner = core;
    const insert = wrap.mark + inner + wrap.mark;
    return { start: s, end: e, insert, selStart: s + wrap.mark.length, selEnd: s + wrap.mark.length + inner.length };
  }

  const pre = PREFIX[kind];
  if (pre) {
    const lineStart = value.lastIndexOf('\n', s - 1) + 1;
    let lineEnd = value.indexOf('\n', e > s && value[e - 1] === '\n' ? e - 1 : e);
    if (lineEnd === -1) lineEnd = value.length;
    const block = value.slice(lineStart, lineEnd);
    if (block.trim() === '') {
      const insert = pre.prefix + pre.placeholder;
      return { start: lineStart, end: lineEnd, insert, selStart: lineStart + pre.prefix.length, selEnd: lineStart + insert.length };
    }
    const lines = block.split('\n');
    const filled = lines.filter((l) => l.trim() !== '');
    const allHave = filled.every((l) => pre.re.test(l));
    // 이미 모두 같은 표식이면 해제(토글), 아니면 비어 있지 않은 줄마다 표식을 붙인다(다른 제목 수준·목록 표식은 바꿔 끼움).
    const next = lines
      .map((l) => {
        if (l.trim() === '') return l;
        const body = l.replace(pre.re, '');
        return allHave ? body : pre.prefix + body;
      })
      .join('\n');
    return { start: lineStart, end: lineEnd, insert: next, selStart: lineStart, selEnd: lineStart + next.length };
  }

  // 0114 878: 무료 각주. 선택이 있으면 그 글을 각주 내용으로, 없으면 자리 글을 넣고 선택한다.
  if (kind === 'footnote') {
    const raw = value.slice(s, e);
    if (raw.trim() !== '') {
      // 앞뒤 공백·줄바꿈은 각주 밖에 둔다(굵게와 같은 규칙).
      s += raw.length - raw.trimStart().length;
      e -= raw.length - raw.trimEnd().length;
    }
    const sel = value.slice(s, e);
    const body = raw.trim() === '' ? FOOTNOTE_PLACEHOLDER : sel.replace(/\s*\n\s*/g, ' ');
    const insert = `^[${body}]`;
    return { start: s, end: e, insert, selStart: s + 2, selEnd: s + 2 + body.length };
  }
  if (kind === 'rule') return blockEdit(value, e, RULE, [RULE.length, RULE.length]);
  // 표: 템플릿 텍스트 삽입만(셀 편집 보조는 v0.3, 533 C). 첫 머리칸 "항목"을 선택.
  return blockEdit(value, e, TABLE_TEMPLATE, [2, 4]);
}

/** Ctrl/Cmd+B·I (Alt·Shift 조합 제외: AltGr·기존 Alt+1/2/3과 충돌 0) */
export function formatFromKey(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }): FormatKind | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return null;
  const k = e.key.toLowerCase();
  return k === 'b' ? 'bold' : k === 'i' ? 'italic' : null;
}

/** 도움말 표: 기존 단축키(#278) + 신규. app.ts 실제 바인딩과 테스트로 대조한다. */
export const SHORTCUT_ROWS: Array<[string, string]> = [
  ['Ctrl/⌘ + B', '굵게'],
  ['Ctrl/⌘ + I', '기울임'],
  ['Ctrl/⌘ + S', 'PDF 저장'],
  ['Ctrl/⌘ + Enter', '바로 다시 조판'],
  ['Alt + 1 / 2 / 3', '조판 프리셋 전환'],
  ['Alt + ↑ / ↓', '줄 위아래로 옮기기'],
  ['Esc', '알림·도움말 닫기'],
];
