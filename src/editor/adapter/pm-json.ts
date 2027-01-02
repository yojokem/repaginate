// 축5(편집) · spike/pm-editor (1336 조건 1 · S-4 · S-5) · 참조 패턴: ProseMirror 문서 JSON
// 우리 IR 블록 <-> ProseMirror JSON. 정본은 IR이고 엔진 고유 형식은 .rpage에 넣지 않는다.
// 이 파일은 ProseMirror를 import하지 않는다. 설치한 뒤 PM_SCHEMA_SPEC으로 new Schema()를 만든다.
import type { Block, BlockType, Inline, InlineMark, ListItem } from '../../ir/types';
import { safeHref } from '../../ir/markdown';

export interface PmMark {
  type: string;
  attrs?: Record<string, unknown>;
}
export interface PmNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: PmNode[];
  text?: string;
  marks?: PmMark[];
}

const id = { id: { default: '' } };
export const PM_SCHEMA_SPEC = {
  nodes: {
    doc: { content: 'block*' },
    paragraph: { group: 'block', content: 'text*', attrs: id },
    heading: { group: 'block', content: 'text*', attrs: { ...id, level: { default: 1 } } },
    quote: { group: 'block', content: 'text*', attrs: id },
    code_block: { group: 'block', content: 'text*', marks: '', code: true, attrs: { ...id, lang: { default: '' } } },
    rule: { group: 'block', attrs: id },
    pagebreak: { group: 'block', attrs: id },
    list: { group: 'block', content: 'list_item*', attrs: { ...id, ordered: { default: false } } },
    list_item: { content: 'text*', attrs: { depth: { default: 0 }, checked: { default: null } } },
    table: { group: 'block', content: 'table_row*', attrs: { ...id, align: { default: [] } } },
    table_row: { content: 'table_cell*' },
    table_cell: { content: 'text*' },
    text: {},
  },
  marks: { bold: {}, italic: {}, code: { excludes: '' }, link: { attrs: { href: {} } }, footnote: {} },
};

const MARKS: readonly InlineMark[] = ['bold', 'italic', 'code', 'link', 'footnote'];

function toText(inlines: readonly Inline[] = []): PmNode[] {
  return inlines
    .filter((i) => i.text !== '') // ProseMirror는 빈 글자 노드를 허용하지 않는다
    .map((i) => {
      const marks: PmMark[] = (i.marks ?? []).flatMap((m): PmMark[] => {
        if (m !== 'link') return [{ type: m }];
        const href = safeHref(i.href ?? '');
        return href ? [{ type: 'link', attrs: { href } }] : [];
      });
      return { type: 'text', text: i.text, ...(marks.length ? { marks } : {}) };
    });
}

export function blocksToPm(blocks: readonly Block[]): PmNode {
  const content = blocks.map((b): PmNode => {
    const attrs = { id: b.id };
    switch (b.type) {
      case 'heading':
        return { type: 'heading', attrs: { ...attrs, level: b.level ?? 1 }, content: toText(b.inlines) };
      case 'code':
        return { type: 'code_block', attrs: { ...attrs, lang: b.lang ?? '' }, content: b.code ? [{ type: 'text', text: b.code }] : [] };
      case 'list':
        return {
          type: 'list',
          attrs: { ...attrs, ordered: b.ordered === true },
          content: (b.items ?? []).map((it) => ({
            type: 'list_item',
            attrs: { depth: it.depth, checked: it.checked ?? null },
            content: toText(it.inlines),
          })),
        };
      case 'table':
        return {
          type: 'table',
          attrs: { ...attrs, align: [...(b.align ?? [])] },
          content: (b.rows ?? []).map((r) => ({ type: 'table_row', content: r.map((c) => ({ type: 'table_cell', content: toText(c) })) })),
        };
      case 'rule':
      case 'pagebreak':
        return { type: b.type, attrs };
      default:
        return { type: b.type, attrs, content: toText(b.inlines) };
    }
  });
  return { type: 'doc', content };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const kids = (n: unknown): unknown[] => (isObj(n) && Array.isArray(n.content) ? n.content : []);
const attr = (n: unknown, k: string): unknown => (isObj(n) && isObj(n.attrs) ? n.attrs[k] : undefined);
const ofType = (n: unknown, t: string) => kids(n).filter((c) => isObj(c) && c.type === t);

/** 글자 노드만 남긴다. 모르는 노드·mark·속성과 위험한 링크는 버린다. 서식이 같은 이웃은 합친다. */
function fromText(node: unknown): Inline[] {
  const out: Inline[] = [];
  for (const c of ofType(node, 'text')) {
    const t = c as Record<string, unknown>;
    if (typeof t.text !== 'string' || !t.text) continue;
    const found = new Set<InlineMark>();
    let href: string | null = null;
    for (const m of Array.isArray(t.marks) ? t.marks : []) {
      if (!isObj(m) || !MARKS.includes(m.type as InlineMark)) continue;
      if (m.type === 'link') {
        if (href) continue; // 첫 번째 안전한 링크만 쓴다
        const h = attr(m, 'href');
        href = typeof h === 'string' ? safeHref(h) : null;
        if (!href) continue;
      }
      found.add(m.type as InlineMark);
    }
    const marks = MARKS.filter((m) => found.has(m));
    const item: Inline = { text: t.text, ...(marks.length ? { marks } : {}), ...(href ? { href } : {}) };
    const last = out[out.length - 1];
    if (last && last.href === item.href && (last.marks ?? []).join() === (item.marks ?? []).join()) last.text += item.text;
    else out.push(item);
  }
  return out;
}

const TYPES: Record<string, BlockType> = {
  paragraph: 'paragraph', heading: 'heading', quote: 'quote', code_block: 'code',
  rule: 'rule', pagebreak: 'pagebreak', list: 'list', table: 'table',
};

/** 결과는 저장 전에 parseDocumentIR(0190)도 통과시켜야 한다. */
export function pmToBlocks(doc: unknown): Block[] {
  const valid = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v);
  // 새 id가 뒤 블록의 원래 id를 빼앗지 않게 먼저 모두 예약한다
  const reserved = new Set<string>(kids(doc).map((k) => attr(k, 'id')).filter(valid));
  const used = new Set<string>();
  const out: Block[] = [];
  let n = 0;
  for (const node of kids(doc)) {
    if (!isObj(node) || typeof node.type !== 'string' || !Object.hasOwn(TYPES, node.type)) continue;
    const type = TYPES[node.type]!;
    let bid = attr(node, 'id');
    // 편집기에서 블록을 나누거나 복사하면 id가 겹치거나 비므로 새로 붙인다
    if (!valid(bid) || used.has(bid)) {
      do bid = `pm${++n}`;
      while (used.has(bid as string) || reserved.has(bid as string));
    }
    used.add(bid as string);
    const b: Block = { id: bid as string, type };
    if (type === 'paragraph' || type === 'quote' || type === 'heading') b.inlines = fromText(node);
    if (type === 'heading') {
      const l = attr(node, 'level');
      b.level = typeof l === 'number' && l >= 1 && l <= 4 ? Math.round(l) : 1;
    }
    if (type === 'code') {
      b.code = fromText(node).map((i) => i.text).join('');
      const lang = attr(node, 'lang');
      if (typeof lang === 'string' && /^[A-Za-z0-9_+-]{1,32}$/.test(lang)) b.lang = lang;
    }
    if (type === 'list') {
      b.ordered = attr(node, 'ordered') === true;
      b.items = ofType(node, 'list_item').map((it) => {
        const d = attr(it, 'depth');
        const li: ListItem = { inlines: fromText(it), depth: typeof d === 'number' && d >= 0 && d <= 5 ? Math.round(d) : 0 };
        const ck = attr(it, 'checked');
        if (typeof ck === 'boolean' && !b.ordered) li.checked = ck;
        return li;
      });
    }
    if (type === 'table') {
      b.rows = ofType(node, 'table_row').map((r) => ofType(r, 'table_cell').map(fromText));
      const cols = Math.max(0, ...b.rows.map((r) => r.length));
      const al = attr(node, 'align');
      b.align = Array.from({ length: cols }, (_, c) => {
        const a = Array.isArray(al) ? al[c] : null;
        return a === 'left' || a === 'center' || a === 'right' ? a : null;
      });
    }
    out.push(b);
  }
  return out;
}
