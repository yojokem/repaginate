// 기둥2: 원고(마크다운)를 내보내기용 블록으로 나눈다. 의존성 0. 지원: 제목·문단·목록·표·굵게·기울임. 그 밖은 글자 그대로.
export interface Run { text: string; bold?: boolean; italic?: boolean }
export type Block =
  | { kind: 'heading'; level: number; runs: Run[] }
  | { kind: 'para'; runs: Run[] }
  | { kind: 'item'; ordered: boolean; level: number; runs: Run[] }
  | { kind: 'table'; rows: Run[][][] };

// XML 1.0에서 쓸 수 없는 제어 문자·짝 없는 서로게이트를 지운 뒤 이스케이프한다.
const XML_BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
export function xmlText(s: string): string {
  return s.replace(XML_BAD, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function parseInline(s: string): Run[] {
  const runs: Run[] = [];
  const re = /(\*\*\*|\*\*|\*)(?=\S)([\s\S]*?\S)\1(?!\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) !== null) {
    if (m.index > last) runs.push({ text: s.slice(last, m.index) });
    const mark = m[1];
    runs.push({ text: m[2], ...(mark !== '*' ? { bold: true } : {}), ...(mark !== '**' ? { italic: true } : {}) });
    last = re.lastIndex;
  }
  if (last < s.length) runs.push({ text: s.slice(last) });
  return runs;
}

const splitRow = (line: string): string[] => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
const TABLE_RULE = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;

export function markdownToBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ kind: 'para', runs: parseInline(para.join(' ')) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) { flush(); continue; }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) { flush(); out.push({ kind: 'heading', level: h[1].length, runs: parseInline(h[2].trim()) }); continue; }
    if (line.includes('|') && i + 1 < lines.length && lines[i + 1].includes('|') && TABLE_RULE.test(lines[i + 1])) {
      flush();
      const rows = [splitRow(line)];
      for (i += 2; i < lines.length && lines[i].trim() && lines[i].includes('|'); i++) rows.push(splitRow(lines[i]));
      i--;
      const cols = Math.max(...rows.map((r) => r.length));
      out.push({ kind: 'table', rows: rows.map((r) => Array.from({ length: cols }, (_, c) => parseInline(r[c] ?? ''))) });
      continue;
    }
    const li = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/.exec(line);
    if (li) {
      flush();
      out.push({ kind: 'item', ordered: /\d/.test(li[2]), level: Math.min(3, Math.floor(li[1].length / 2)), runs: parseInline(li[3]) });
      continue;
    }
    para.push(line.trim());
  }
  flush();
  return out;
}
