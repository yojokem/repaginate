/**
 * 0190 · 축2: 마크다운 ↔ IR 블록 변환(순수 함수). core/transpile.ts와 같은 블록 규칙을 IR로 옮긴다.
 * 참조 패턴: CommonMark 블록 구조 · Pandoc AST(블록/인라인 분리).
 * - 안전: 링크는 http·https·mailto만 href로 남기고 나머지는 글자로 둔다(javascript: 등 차단).
 */
import type { Block, Inline, InlineMark, ListItem } from './types';

const SAFE_HREF = /^(https?:\/\/|mailto:)/i;
const PAGEBREAK_LINE = /^\s*(?:<!--\s*pagebreak\s*-->|\\newpage)\s*$/;
const QUOTE_LINE = /^\s{0,3}>\s?(.*)$/;
const TABLE_SEP = /^\s*\|?[\s:-]+\|[\s|:-]*$/;

export function safeHref(url: string): string | null {
  const u = url.trim();
  return SAFE_HREF.test(u) && !/[\s<>"']/.test(u) ? u : null;
}

function pushText(out: Inline[], text: string, marks?: InlineMark[]): void {
  if (!text) return;
  const last = out[out.length - 1];
  if (!marks && last && !last.marks && !last.href) {
    last.text += text;
    return;
  }
  out.push(marks ? { text, marks } : { text });
}

/** 인라인: `코드`, **굵게**, *기울임*·_기울임_, [글](주소), ^[각주]. 중첩 marks는 1단계만. */
export function parseInlines(src: string): Inline[] {
  const out: Inline[] = [];
  const re = /`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*|_([^_]+)_|\[([^\]]+)\]\(([^)\s]+)\)|\^\[([^\]]+)\]|\\([\\`*_[\]^])/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    pushText(out, src.slice(last, m.index));
    last = re.lastIndex;
    if (m[1] !== undefined) out.push({ text: m[1], marks: ['code'] });
    else if (m[2] !== undefined) out.push({ text: m[2], marks: ['bold'] });
    else if (m[3] !== undefined || m[4] !== undefined) out.push({ text: (m[3] ?? m[4]) as string, marks: ['italic'] });
    else if (m[5] !== undefined) {
      const href = safeHref(m[6]);
      if (href) out.push({ text: m[5], marks: ['link'], href });
      else pushText(out, m[5]);
    } else if (m[7] !== undefined) out.push({ text: m[7], marks: ['footnote'] });
    else if (m[8] !== undefined) pushText(out, m[8]);
  }
  pushText(out, src.slice(last));
  return out;
}

function escapeMd(t: string): string {
  return t.replace(/([\\`*_[\]^])/g, '\\$1');
}

export function inlinesToMarkdown(inlines: readonly Inline[]): string {
  return inlines
    .map((i) => {
      const m = i.marks?.[0];
      if (m === 'code') return `\`${i.text.replace(/`/g, '')}\``;
      if (m === 'bold') return `**${escapeMd(i.text)}**`;
      if (m === 'italic') return `*${escapeMd(i.text)}*`;
      if (m === 'link' && i.href) return `[${escapeMd(i.text)}](${i.href})`;
      if (m === 'footnote') return `^[${escapeMd(i.text)}]`;
      return escapeMd(i.text);
    })
    .join('');
}

function splitRow(line: string): string[] {
  const t = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '');
  return t.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
}

function parseAlign(sep: string): ('left' | 'center' | 'right' | null)[] {
  return splitRow(sep).map((c) => {
    const l = c.startsWith(':');
    const r = c.endsWith(':');
    return l && r ? 'center' : r ? 'right' : l ? 'left' : null;
  });
}

/** 블록 id는 호출자가 접두사를 주고 순번을 붙인다(결정적 · 시험 재현 가능). */
export function markdownToBlocks(md: string, idPrefix = 'b'): Block[] {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let n = 0;
  const nextId = () => `${idPrefix}${n++}`;
  let para: string[] = [];
  const flushPara = () => {
    if (para.length) blocks.push({ id: nextId(), type: 'paragraph', inlines: parseInlines(para.join(' ')) });
    para = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trimStart().startsWith('```')) {
      flushPara();
      const lang = line.trim().slice(3).trim();
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith('```')) body.push(lines[i++]);
      blocks.push({ id: nextId(), type: 'code', code: body.join('\n'), ...(lang ? { lang } : {}) });
      continue;
    }
    if (line.trim() === '') {
      flushPara();
      continue;
    }
    if (PAGEBREAK_LINE.test(line)) {
      flushPara();
      blocks.push({ id: nextId(), type: 'pagebreak' });
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      flushPara();
      blocks.push({ id: nextId(), type: 'rule' });
      continue;
    }
    if (line.includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1])) {
      flushPara();
      const header = splitRow(line);
      const align = parseAlign(lines[i + 1]);
      const rows: Inline[][][] = [header.map(parseInlines)];
      i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') rows.push(splitRow(lines[i++]).map(parseInlines));
      i--;
      blocks.push({ id: nextId(), type: 'table', rows, align });
      continue;
    }
    if (QUOTE_LINE.test(line)) {
      flushPara();
      const body: string[] = [];
      while (i < lines.length && QUOTE_LINE.test(lines[i])) body.push(lines[i++].replace(QUOTE_LINE, '$1').trim());
      i--;
      blocks.push({ id: nextId(), type: 'quote', inlines: parseInlines(body.filter(Boolean).join(' ')) });
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      flushPara();
      blocks.push({ id: nextId(), type: 'heading', level: heading[1].length, inlines: parseInlines(heading[2].trim()) });
      continue;
    }
    const li = line.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
    if (li) {
      flushPara();
      const ordered = /\d/.test(li[2]);
      const items: ListItem[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
        if (!m || /\d/.test(m[2]) !== ordered) break;
        const depth = Math.min(5, Math.floor(m[1].replace(/\t/g, '  ').length / 2));
        const task = !ordered ? m[3].match(/^\[([ xX])\]\s+(.*)$/) : null;
        items.push(task ? { inlines: parseInlines(task[2]), checked: task[1].toLowerCase() === 'x', depth } : { inlines: parseInlines(m[3]), depth });
        i++;
      }
      i--;
      blocks.push({ id: nextId(), type: 'list', ordered, items });
      continue;
    }
    para.push(line.trim());
  }
  flushPara();
  return blocks;
}

export function blocksToMarkdown(blocks: readonly Block[]): string {
  const out: string[] = [];
  for (const b of blocks) {
    switch (b.type) {
      case 'paragraph':
        out.push(inlinesToMarkdown(b.inlines ?? []));
        break;
      case 'heading':
        out.push(`${'#'.repeat(Math.min(4, Math.max(1, b.level ?? 1)))} ${inlinesToMarkdown(b.inlines ?? [])}`);
        break;
      case 'quote':
        out.push(`> ${inlinesToMarkdown(b.inlines ?? [])}`);
        break;
      case 'rule':
        out.push('---');
        break;
      case 'pagebreak':
        out.push('<!-- pagebreak -->');
        break;
      case 'code':
        out.push(`\`\`\`${b.lang ?? ''}\n${b.code ?? ''}\n\`\`\``);
        break;
      case 'list':
        out.push(
          (b.items ?? [])
            .map((it, k) => {
              const pad = '  '.repeat(it.depth);
              const mark = b.ordered ? `${k + 1}.` : '-';
              const box = it.checked === undefined ? '' : it.checked ? '[x] ' : '[ ] ';
              return `${pad}${mark} ${box}${inlinesToMarkdown(it.inlines)}`;
            })
            .join('\n'),
        );
        break;
      case 'table': {
        const rows = b.rows ?? [];
        if (!rows.length) break;
        const cols = Math.max(...rows.map((r) => r.length));
        const cell = (r: Inline[][], c: number) => inlinesToMarkdown(r[c] ?? []).replace(/\|/g, '\\|');
        const sep = Array.from({ length: cols }, (_, c) => {
          const a = b.align?.[c] ?? null;
          return a === 'center' ? ':---:' : a === 'right' ? '---:' : a === 'left' ? ':---' : '---';
        });
        const lines = [`| ${Array.from({ length: cols }, (_, c) => cell(rows[0], c)).join(' | ')} |`, `| ${sep.join(' | ')} |`];
        for (const r of rows.slice(1)) lines.push(`| ${Array.from({ length: cols }, (_, c) => cell(r, c)).join(' | ')} |`);
        out.push(lines.join('\n'));
        break;
      }
    }
  }
  return out.join('\n\n');
}
