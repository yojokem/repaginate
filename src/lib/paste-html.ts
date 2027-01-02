import { normalizePaste, normalizePasteMarkdown } from '../normalizePaste';

/** 대용량 HTML 클립보드 메인 스레드 블로킹 방지 상한 (512 KB 초과 시 text/plain 폴백) */
export const MAX_CLIPBOARD_HTML_CHARS = 512_000;

const SAFE_HREF_RE = /^(https?:\/\/|mailto:)/i;
const IGNORED_TAGS = new Set([
  'script',
  'style',
  'meta',
  'link',
  'title',
  'head',
  'svg',
  'noscript',
  'template',
  'iframe',
  'object',
]);

const RICH_HTML_TAG_RE = /<(h[1-6]|table|tr|td|th|ul|ol|li|pre|blockquote|annotation|strong|b|em|i|code|a)\b/i;
const EXISTING_MD_STRUCTURE_RE =
  /(^#{1,6}\s+\S|^```|^\s*[-*+]\s+\[[ xX]\]|\|.+\|\r?\n\s*\|?[\s:-]+\|)/m;

interface HtmlElementNode {
  kind: 'element';
  tag: string;
  attrs: Record<string, string>;
  children: HtmlNode[];
}

interface HtmlTextNode {
  kind: 'text';
  value: string;
}

type HtmlNode = HtmlElementNode | HtmlTextNode;

const VOID_TAGS = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'col', 'area', 'base', 'source', 'wbr']);

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
  nbsp: '\u00A0', // CB4-a ②안: NBSP 원형 보존
  mdash: '\u2014',
  ndash: '\u2013',
  bull: '•',
  hellip: '…',
};

export function decodeHtmlEntities(raw: string): string {
  return raw.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z0-9]+);/g, (full, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const cp = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    }
    if (entity.startsWith('#')) {
      const cp = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    }
    const lower = entity.toLowerCase();
    return lower in NAMED_ENTITIES ? NAMED_ENTITIES[lower] : full;
  });
}

function parseAttributes(attrText: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(attrText)) !== null) {
    const name = m[1].toLowerCase();
    const val = m[2] ?? m[3] ?? m[4] ?? '';
    attrs[name] = decodeHtmlEntities(val);
  }
  return attrs;
}

/**
 * 라이브 DOM 삽입·스크립트 실행·외부 이미지 네트워크 요청이 0건인 순수 불활성 HTML 파서.
 * 브라우저와 Node 22 테스트 환경에서 100% 동일하게 동작한다.
 */
function parseInertHtml(html: string): HtmlElementNode {
  // 주석 다음에 <!DOCTYPE>·<?xml?> 같은 선언도 지운다(브라우저처럼 본문이 아님, MED-1195-1).
  const cleaned = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[!?][^<>]*>/g, '');
  const root: HtmlElementNode = { kind: 'element', tag: 'root', attrs: {}, children: [] };
  const stack: HtmlElementNode[] = [root];
  const tokenRe = /<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)([^<>]*?)(\/?)>|([^<]+)/g;

  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(cleaned)) !== null) {
    const textChunk = match[5];
    if (textChunk !== undefined) {
      const parent = stack[stack.length - 1];
      if (!IGNORED_TAGS.has(parent.tag)) {
        parent.children.push({ kind: 'text', value: decodeHtmlEntities(textChunk) });
      }
      continue;
    }

    const isClosing = match[1] === '/';
    const tag = match[2].toLowerCase();
    const attrRaw = match[3] ?? '';
    const selfClosing = match[4] === '/' || VOID_TAGS.has(tag);

    if (isClosing) {
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].tag === tag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }

    const node: HtmlElementNode = {
      kind: 'element',
      tag,
      attrs: parseAttributes(attrRaw),
      children: [],
    };
    const parent = stack[stack.length - 1];
    if (!IGNORED_TAGS.has(parent.tag)) {
      parent.children.push(node);
    }
    if (!selfClosing) {
      stack.push(node);
    }
  }
  return root;
}

function getPlainText(node: HtmlNode): string {
  if (node.kind === 'text') return node.value;
  if (IGNORED_TAGS.has(node.tag)) return '';
  if (node.tag === 'br') return '\n';
  return node.children.map(getPlainText).join('');
}

function findLatexAnnotation(node: HtmlElementNode): string | null {
  if (
    node.tag === 'annotation' &&
    (node.attrs['encoding'] ?? '').toLowerCase().includes('tex')
  ) {
    const tex = getPlainText(node).trim();
    return tex || null;
  }
  for (const child of node.children) {
    if (child.kind === 'element') {
      const found = findLatexAnnotation(child);
      if (found) return found;
    }
  }
  return null;
}

function isGoogleDocsWrapperBold(node: HtmlElementNode): boolean {
  const id = node.attrs['id'] ?? '';
  const style = node.attrs['style'] ?? '';
  if (id.startsWith('docs-internal-guid')) return true;
  if (/font-weight\s*:\s*(normal|400)\b/i.test(style)) return true;
  return false;
}

function isNonItalicStyle(node: HtmlElementNode): boolean {
  const style = node.attrs['style'] ?? '';
  return /font-style\s*:\s*normal\b/i.test(style);
}

function isKatexVisualDuplicate(node: HtmlElementNode): boolean {
  const cls = node.attrs['class'] ?? '';
  if (/\bkatex-html\b/.test(cls)) return true;
  if (node.attrs['aria-hidden'] === 'true' && /\bkatex\b|\bmspace\b|\bstrut\b/.test(cls)) {
    return true;
  }
  return false;
}

function renderInline(nodes: HtmlNode[]): string {
  let out = '';
  for (const node of nodes) {
    if (node.kind === 'text') {
      out += node.value.replace(/\r\n?/g, '\n').replace(/[ \t\n]+/g, ' ');
      continue;
    }
    if (IGNORED_TAGS.has(node.tag) || isKatexVisualDuplicate(node)) continue;

    // KaTeX / MathML 수식 컨테이너: <annotation encoding="application/x-tex"> 우선 추출 (#471)
    const cls = node.attrs['class'] ?? '';
    if (node.tag === 'math' || /\bkatex(-mathml|-display)?\b/.test(cls)) {
      const tex = findLatexAnnotation(node);
      if (tex) {
        const isDisplay = /\bkatex-display\b/.test(cls) || node.attrs['display'] === 'block';
        out += isDisplay ? `\n\n$$${tex}$$\n\n` : `$${tex}$`;
        continue;
      }
    }
    if (node.tag === 'annotation') {
      const tex = getPlainText(node).trim();
      if (tex) out += `$${tex}$`;
      continue;
    }

    if (node.tag === 'br') {
      out += '\n';
      continue;
    }
    if (node.tag === 'input' && (node.attrs['type'] ?? '').toLowerCase() === 'checkbox') {
      const checked = 'checked' in node.attrs && node.attrs['checked'] !== 'false';
      out += checked ? '[x] ' : '[ ] ';
      continue;
    }

    const inner = renderInline(node.children);
    if (node.tag === 'strong' || node.tag === 'b') {
      if (isGoogleDocsWrapperBold(node) || !inner.trim()) {
        out += inner;
      } else {
        out += `**${inner.trim()}**`;
      }
      continue;
    }
    if (node.tag === 'em' || node.tag === 'i') {
      if (isNonItalicStyle(node) || !inner.trim()) {
        out += inner;
      } else {
        out += `*${inner.trim()}*`;
      }
      continue;
    }
    if (node.tag === 'code') {
      const rawCode = getPlainText(node).replace(/\r?\n/g, ' ').trim();
      out += rawCode ? `\`${rawCode}\`` : '';
      continue;
    }
    if (node.tag === 'a') {
      const href = (node.attrs['href'] ?? '').trim();
      const label = inner.trim();
      if (label && SAFE_HREF_RE.test(href)) {
        out += `[${label}](${href})`;
      } else {
        out += inner;
      }
      continue;
    }
    // Google Docs span font-weight:700
    const style = node.attrs['style'] ?? '';
    if (node.tag === 'span' && /font-weight\s*:\s*(bold|[6-9]00)\b/i.test(style) && inner.trim()) {
      out += `**${inner.trim()}**`;
      continue;
    }
    out += inner;
  }
  return out;
}

function collectTableRows(node: HtmlElementNode, rows: string[][]): void {
  if (node.tag === 'tr') {
    const cells: string[] = [];
    for (const child of node.children) {
      if (child.kind === 'element' && (child.tag === 'td' || child.tag === 'th')) {
        const cellText = renderInline(child.children)
          .replace(/\s*\n+\s*/g, ' ')
          .replace(/\|/g, '/')
          .trim();
        const colspan = Math.min(12, Math.max(1, Number.parseInt(child.attrs['colspan'] ?? '1', 10) || 1));
        cells.push(cellText);
        for (let k = 1; k < colspan; k++) cells.push('');
      }
    }
    if (cells.length > 0) rows.push(cells);
    return;
  }
  for (const child of node.children) {
    if (child.kind === 'element') collectTableRows(child, rows);
  }
}

function renderTable(tableNode: HtmlElementNode): string {
  const rows: string[][] = [];
  collectTableRows(tableNode, rows);
  if (rows.length === 0) return '';
  const colCount = Math.max(1, ...rows.map((r) => r.length));
  const padRow = (r: string[]) => {
    const padded = r.slice(0, colCount);
    while (padded.length < colCount) padded.push('');
    return `| ${padded.join(' | ')} |`;
  };
  const headerLine = padRow(rows[0]);
  const sepLine = `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`;
  const bodyLines = rows.slice(1).map(padRow);
  return [headerLine, sepLine, ...bodyLines].join('\n');
}

function renderList(listNode: HtmlElementNode, ordered: boolean, depth: number): string {
  const lines: string[] = [];
  let index = 1;
  const indent = '  '.repeat(depth);

  for (const child of listNode.children) {
    if (child.kind !== 'element') continue;
    if (child.tag === 'ul' || child.tag === 'ol') {
      const nested = renderList(child, child.tag === 'ol', depth + 1);
      if (nested) lines.push(nested);
      continue;
    }
    if (child.tag !== 'li') continue;

    const inlineParts: HtmlNode[] = [];
    const nestedLists: HtmlElementNode[] = [];
    for (const liChild of child.children) {
      if (liChild.kind === 'element' && (liChild.tag === 'ul' || liChild.tag === 'ol')) {
        nestedLists.push(liChild);
      } else {
        inlineParts.push(liChild);
      }
    }
    const text = renderInline(inlineParts).replace(/\s*\n+\s*/g, ' ').trim();
    if (text) {
      const checkboxMatch = text.match(/^(\[[ xX]\])\s*(.*)$/);
      if (checkboxMatch) {
        lines.push(`${indent}- ${checkboxMatch[1].toLowerCase()} ${checkboxMatch[2]}`);
      } else {
        const marker = ordered ? `${index}.` : '-';
        lines.push(`${indent}${marker} ${text}`);
      }
      index += 1;
    }
    for (const nested of nestedLists) {
      const sub = renderList(nested, nested.tag === 'ol', depth + 1);
      if (sub) lines.push(sub);
    }
  }
  return lines.join('\n');
}

function renderBlocks(nodes: HtmlNode[], depth = 0): string {
  const chunks: string[] = [];
  let inlineBuf: HtmlNode[] = [];

  const flushInline = () => {
    if (inlineBuf.length === 0) return;
    const text = renderInline(inlineBuf).trim();
    inlineBuf = [];
    if (text) chunks.push(text);
  };

  for (const node of nodes) {
    if (node.kind === 'text') {
      inlineBuf.push(node);
      continue;
    }
    if (IGNORED_TAGS.has(node.tag) || isKatexVisualDuplicate(node)) continue;

    if (/^h[1-6]$/.test(node.tag)) {
      flushInline();
      const level = Math.min(4, Number.parseInt(node.tag[1], 10) || 1);
      const headingText = renderInline(node.children).replace(/\s*\n+\s*/g, ' ').trim();
      if (headingText) chunks.push(`${'#'.repeat(level)} ${headingText}`);
      continue;
    }
    if (node.tag === 'table') {
      flushInline();
      const tbl = renderTable(node);
      if (tbl) chunks.push(tbl);
      continue;
    }
    if (node.tag === 'ul' || node.tag === 'ol') {
      flushInline();
      const list = renderList(node, node.tag === 'ol', depth);
      if (list) chunks.push(list);
      continue;
    }
    if (node.tag === 'pre') {
      flushInline();
      const code = getPlainText(node).replace(/^\n+|\n+$/g, '');
      chunks.push(`\`\`\`\n${code}\n\`\`\``);
      continue;
    }
    if (node.tag === 'hr') {
      flushInline();
      chunks.push('---');
      continue;
    }
    if (
      node.tag === 'p' ||
      node.tag === 'div' ||
      node.tag === 'section' ||
      node.tag === 'article' ||
      node.tag === 'header' ||
      node.tag === 'footer' ||
      node.tag === 'blockquote' ||
      node.tag === 'body' ||
      node.tag === 'html' ||
      node.tag === 'main'
    ) {
      flushInline();
      const inner = renderBlocks(node.children, depth);
      if (inner.trim()) chunks.push(inner.trim());
      continue;
    }
    if (isGoogleDocsWrapperBold(node)) {
      flushInline();
      const inner = renderBlocks(node.children, depth);
      if (inner.trim()) chunks.push(inner.trim());
      continue;
    }

    inlineBuf.push(node);
  }
  flushInline();
  return chunks.join('\n\n');
}

export function clipboardHtmlToMarkdown(html: string): string {
  if (!html || html.length > MAX_CLIPBOARD_HTML_CHARS) return '';
  const ast = parseInertHtml(html);
  const md = renderBlocks(ast.children);
  return normalizePasteMarkdown(md);
}

export function shouldUpgradeHtmlPaste(plain: string, html: string): boolean {
  if (!html || html.length > MAX_CLIPBOARD_HTML_CHARS) return false;
  if (!RICH_HTML_TAG_RE.test(html)) return false;
  if (plain && EXISTING_MD_STRUCTURE_RE.test(plain)) return false;
  return true;
}

/**
 * 17-3 #471 · 231-피클 AC-2:
 * 네이티브 `paste` 이벤트의 ClipboardData에서 구조화 마크다운(text/html 우선, text/plain 폴백)을 추출한다.
 * Clipboard readText API를 호출하지 않으므로 iOS Safari 2중 팝업 및 인앱 WebView NotAllowedError가 발생하지 않는다.
 */
export function extractClipboardMarkdown(
  clipboardData: { getData: (format: string) => string } | null | undefined,
): string | null {
  if (!clipboardData) return null;
  const plain = clipboardData.getData('text/plain') ?? '';
  const html = clipboardData.getData('text/html') ?? '';
  if (!plain && !html) return null;

  if (shouldUpgradeHtmlPaste(plain, html)) {
    const upgraded = clipboardHtmlToMarkdown(html);
    if (upgraded.trim().length > 0) {
      return upgraded;
    }
  }
  return normalizePaste(plain);
}

export function insertTextAtSelection(
  currentValue: string,
  selectionStart: number,
  selectionEnd: number,
  inserted: string,
): { value: string; cursor: number } {
  const start = Math.max(0, Math.min(currentValue.length, selectionStart));
  const end = Math.max(start, Math.min(currentValue.length, selectionEnd));
  const value = `${currentValue.slice(0, start)}${inserted}${currentValue.slice(end)}`;
  return { value, cursor: start + inserted.length };
}
