// 기둥2: PDF 글 추출 1차(브라우저 로컬 · 의존성 0 · 외부 요청 0).
// 읽는 것: 글 층이 있는 PDF(FlateDecode, ToUnicode 글꼴). 못 읽는 것(암호화·스캔 그림·글자 대응표 없음)은 안내하고 던진다.
export const PDF_MESSAGES = {
  TOO_LARGE: 'PDF가 너무 커서 열지 않았어요(10 MB · 200쪽까지). 지금 원문은 그대로 있어요.',
  ENCRYPTED: '암호가 걸린 PDF는 열 수 없어요. 암호를 푼 뒤 다시 불러와 주세요. 지금 원문은 그대로 있어요.',
  NO_TEXT: 'PDF에서 글자를 찾지 못했어요. 스캔한 그림 PDF는 아직 읽지 못해요. 지금 원문은 그대로 있어요.',
  UNMAPPED: '이 PDF의 글꼴에는 글자 대응표가 없어 글을 옮길 수 없어요. 지금 원문은 그대로 있어요.',
  BROKEN: 'PDF 구조를 읽지 못했어요. 지금 원문은 그대로 있어요.',
} as const;

const MAX_FILE = 10 * 1024 * 1024;
const MAX_INFLATED = 60 * 1024 * 1024;
const MAX_PAGES = 200;
const MAX_CHARS = 512_000;
const MAX_TOKENS = 3_000_000;

type PdfValue = number | boolean | null | PdfName | PdfRef | PdfString | PdfValue[] | PdfDict;
interface PdfName { n: string }
interface PdfRef { r: number }
interface PdfString { s: string } // latin1 바이트열
interface PdfDict { d: Map<string, PdfValue> }
interface PdfOp { op: string }

const isName = (v: unknown): v is PdfName => typeof v === 'object' && v !== null && 'n' in v;
const isRef = (v: unknown): v is PdfRef => typeof v === 'object' && v !== null && 'r' in v;
const isStr = (v: unknown): v is PdfString => typeof v === 'object' && v !== null && 's' in v;
const isDict = (v: unknown): v is PdfDict => typeof v === 'object' && v !== null && 'd' in v;

const WS = /[\0\t\n\f\r ]/;
const DELIM = /[\0\t\n\f\r ()<>[\]{}/%]/;

class Lexer {
  constructor(private readonly src: string, public pos = 0) {}

  private skip(): void {
    for (;;) {
      const c = this.src[this.pos];
      if (c === '%') { while (this.pos < this.src.length && !'\r\n'.includes(this.src[this.pos])) this.pos++; }
      else if (c !== undefined && WS.test(c)) this.pos++;
      else return;
    }
  }

  next(depth = 0): PdfValue | PdfOp | undefined {
    if (depth > 64) throw new Error(PDF_MESSAGES.BROKEN);
    this.skip();
    const s = this.src;
    const c = s[this.pos];
    if (c === undefined) return undefined;
    if (c === '/') {
      let j = this.pos + 1;
      while (j < s.length && !DELIM.test(s[j])) j++;
      const name = s.slice(this.pos + 1, j).replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
      this.pos = j;
      return { n: name };
    }
    if (c === '(') return this.literal();
    if (c === '<' && s[this.pos + 1] === '<') {
      this.pos += 2;
      const d = new Map<string, PdfValue>();
      for (;;) {
        const k = this.next(depth + 1);
        if (k === undefined || (typeof k === 'object' && k !== null && 'op' in k && k.op === '>>')) return { d };
        const v = this.next(depth + 1);
        if (isName(k) && v !== undefined && !(typeof v === 'object' && v !== null && 'op' in v)) d.set(k.n, v);
      }
    }
    if (c === '>' && s[this.pos + 1] === '>') { this.pos += 2; return { op: '>>' }; }
    if (c === '<') {
      const end = s.indexOf('>', this.pos);
      if (end < 0) { this.pos = s.length; return undefined; }
      let hex = s.slice(this.pos + 1, end).replace(/[^0-9a-fA-F]/g, '');
      if (hex.length % 2) hex += '0';
      this.pos = end + 1;
      return { s: hex.replace(/../g, (h) => String.fromCharCode(parseInt(h, 16))) };
    }
    if (c === '[') {
      this.pos++;
      const arr: PdfValue[] = [];
      for (;;) {
        const v = this.next(depth + 1);
        if (v === undefined || (typeof v === 'object' && v !== null && 'op' in v && v.op === ']')) return arr;
        if (!(typeof v === 'object' && v !== null && 'op' in v)) arr.push(v);
      }
    }
    if (c === ']' || c === '{' || c === '}' || c === '>' || c === ')') { this.pos++; return { op: c }; }
    let j = this.pos;
    while (j < s.length && !DELIM.test(s[j])) j++;
    const word = s.slice(this.pos, j);
    this.pos = j;
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) {
      const ref = /^\d+$/.test(word) ? /^[\0\t\n\f\r ]+(\d+)[\0\t\n\f\r ]+R(?![^\0\t\n\f\r ()<>[\]{}/%])/.exec(s.slice(this.pos, this.pos + 24)) : null;
      if (ref) { this.pos += ref[0].length; return { r: Number(word) }; }
      return Number(word);
    }
    if (word === 'true') return true;
    if (word === 'false') return false;
    if (word === 'null') return null;
    return { op: word };
  }

  private literal(): PdfString {
    const s = this.src;
    let i = this.pos + 1;
    let depth = 1;
    let out = '';
    while (i < s.length) {
      const c = s[i++];
      if (c === '\\') {
        const e = s[i++];
        const oct = /^[0-7]{1,3}/.exec(s.slice(i - 1, i + 2));
        if (oct) { out += String.fromCharCode(parseInt(oct[0], 8) & 0xff); i += oct[0].length - 1; }
        else if (e === '\r') { if (s[i] === '\n') i++; }
        else if (e !== '\n') out += ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' } as Record<string, string>)[e] ?? e ?? '';
      } else if (c === '(') { depth++; out += c; }
      else if (c === ')') { if (--depth === 0) break; out += c; }
      else out += c;
    }
    this.pos = i;
    return { s: out };
  }
}

const latin1 = (b: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return s;
};
const toBytes = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);

interface PdfObject { value: PdfValue; raw?: string }

class PdfDoc {
  readonly objects = new Map<number, PdfObject>();
  private inflated = 0;

  resolve(v: PdfValue | undefined, depth = 0): PdfValue | undefined {
    if (isRef(v) && depth < 16) return this.resolve(this.objects.get(v.r)?.value, depth + 1);
    return v;
  }
  get(dict: PdfValue | undefined, key: string): PdfValue | undefined {
    const d = this.resolve(dict);
    return isDict(d) ? this.resolve(d.d.get(key)) : undefined;
  }

  /** FlateDecode(또는 무압축)만 푼다. 그 밖의 필터(그림 등)는 null. */
  async stream(v: PdfValue | undefined): Promise<string | null> {
    if (!isRef(v)) return null;
    const obj = this.objects.get(v.r);
    if (obj?.raw === undefined) return null;
    const filter = this.get(obj.value, 'Filter');
    const filters = (Array.isArray(filter) ? filter : filter === undefined ? [] : [filter]).map((f) => (isName(f) ? f.n : '?'));
    if (!filters.length) return obj.raw;
    if (filters.length !== 1 || filters[0] !== 'FlateDecode') return null;
    const body = new Blob([toBytes(obj.raw) as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'));
    const reader = body.getReader();
    const parts: string[] = [];
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        this.inflated += value.length;
        if (this.inflated > MAX_INFLATED) { void reader.cancel(); throw new Error(PDF_MESSAGES.TOO_LARGE); }
        parts.push(latin1(value));
      }
    } catch (err) {
      if (err instanceof Error && err.message === PDF_MESSAGES.TOO_LARGE) throw err;
      if (!parts.length) return null; // 끝 검사값이 어긋난 파일은 읽은 데까지 쓴다
    }
    return parts.join('');
  }

  async load(src: string): Promise<void> {
    const re = /(?:^|[\r\n\0\t\f ])(\d{1,10})[\0\t\n\f\r ]+\d{1,5}[\0\t\n\f\r ]+obj\b/g;
    let m: RegExpExecArray | null;
    let encrypted = false;
    while ((m = re.exec(src)) !== null) {
      const lex = new Lexer(src, re.lastIndex);
      const value = lex.next();
      if (value === undefined || (typeof value === 'object' && value !== null && 'op' in value)) continue;
      const obj: PdfObject = { value };
      const head = /^[\0\t\n\f\r ]*stream(\r\n|\n|\r)/.exec(src.slice(lex.pos, lex.pos + 64));
      if (head && isDict(value)) {
        const start = lex.pos + head[0].length;
        const len = value.d.get('Length');
        let end = typeof len === 'number' && /^[\0\t\n\f\r ]*endstream/.test(src.slice(start + len, start + len + 32)) ? start + len : src.indexOf('endstream', start);
        if (end < 0) end = src.length;
        obj.raw = src.slice(start, end);
        re.lastIndex = end; // 스트림 안의 글자를 객체로 오인하지 않는다
        const type = value.d.get('Type');
        if (isName(type) && type.n === 'XRef' && value.d.has('Encrypt')) encrypted = true;
      }
      this.objects.set(Number(m[1]), obj); // 같은 번호는 뒤(증분 저장본)가 이긴다
    }
    if (encrypted || /trailer[\s\S]{0,2000}?\/Encrypt\b/.test(src)) throw new Error(PDF_MESSAGES.ENCRYPTED);
    for (const [num, obj] of [...this.objects]) {
      const type = this.get(obj.value, 'Type');
      if (!isName(type) || type.n !== 'ObjStm') continue;
      const data = await this.stream({ r: num });
      const n = this.get(obj.value, 'N');
      const first = this.get(obj.value, 'First');
      if (data === null || typeof n !== 'number' || typeof first !== 'number') continue;
      const index = new Lexer(data);
      for (let i = 0; i < Math.min(n, 100_000); i++) {
        const id = index.next();
        const off = index.next();
        if (typeof id !== 'number' || typeof off !== 'number') break;
        const value = new Lexer(data, first + off).next();
        if (value === undefined || (typeof value === 'object' && value !== null && 'op' in value)) continue;
        if (!this.objects.has(id)) this.objects.set(id, { value });
      }
    }
  }

  pages(): PdfDict[] {
    let root: PdfValue | undefined;
    for (const o of this.objects.values()) {
      const type = this.get(o.value, 'Type');
      if (isName(type) && type.n === 'Catalog') root = o.value;
    }
    const out: PdfDict[] = [];
    const seen = new Set<PdfValue>();
    const walk = (node: PdfValue | undefined, inherited: PdfValue | undefined, depth: number) => {
      if (!isDict(node) || seen.has(node) || depth > 32) return;
      seen.add(node);
      const resources = node.d.get('Resources') ?? inherited;
      const kids = this.get(node, 'Kids');
      if (Array.isArray(kids)) { for (const k of kids) walk(this.resolve(k), resources, depth + 1); return; }
      const page = new Map(node.d);
      if (resources !== undefined) page.set('Resources', resources);
      out.push({ d: page });
      if (out.length > MAX_PAGES) throw new Error(PDF_MESSAGES.TOO_LARGE);
    };
    walk(this.get(root, 'Pages'), undefined, 0);
    return out;
  }
}

interface Font {
  bytes: 1 | 2;
  map: Map<number, string> | null;
  width: (code: number) => number; // 1000 단위
}

const utf16be = (s: string): string => {
  let out = '';
  for (let i = 0; i + 1 < s.length; i += 2) out += String.fromCharCode((s.charCodeAt(i) << 8) | s.charCodeAt(i + 1));
  return out;
};
const codeOf = (s: string): number => [...s].reduce((n, c) => n * 256 + c.charCodeAt(0), 0);

function parseCMap(cmap: string): Map<number, string> {
  const map = new Map<number, string>();
  for (const [, kind, body] of cmap.matchAll(/begin(bfchar|bfrange)([\s\S]*?)end\1/g)) {
    const lex = new Lexer(body);
    for (;;) {
      const a = lex.next();
      if (!isStr(a)) break;
      if (kind === 'bfchar') {
        const b = lex.next();
        if (isStr(b)) map.set(codeOf(a.s), utf16be(b.s));
        continue;
      }
      const b = lex.next();
      const c = lex.next();
      if (!isStr(b)) break;
      const lo = codeOf(a.s);
      const hi = Math.min(codeOf(b.s), lo + 0xffff);
      if (Array.isArray(c)) c.forEach((v, i) => { if (isStr(v)) map.set(lo + i, utf16be(v.s)); });
      else if (isStr(c)) {
        const base = utf16be(c.s);
        for (let code = lo; code <= hi && map.size < 200_000; code++) {
          const last = base.charCodeAt(base.length - 1) + (code - lo);
          map.set(code, base.slice(0, -1) + String.fromCharCode(last));
        }
      }
    }
  }
  return map;
}

async function loadFont(doc: PdfDoc, font: PdfValue | undefined): Promise<Font> {
  const dict = doc.resolve(font);
  const toUnicode = isDict(dict) ? dict.d.get('ToUnicode') : undefined;
  const cmap = await doc.stream(toUnicode);
  const map = cmap === null ? null : parseCMap(cmap);
  const subtype = doc.get(dict, 'Subtype');
  if (isName(subtype) && subtype.n === 'Type0') {
    const desc = doc.get(dict, 'DescendantFonts');
    const cid = Array.isArray(desc) ? doc.resolve(desc[0]) : undefined;
    const dw = doc.get(cid, 'DW');
    const widths = new Map<number, number>();
    const w = doc.get(cid, 'W');
    if (Array.isArray(w)) {
      for (let i = 0; i + 1 < w.length && widths.size < 100_000; ) {
        const first = doc.resolve(w[i]) as number;
        const second = doc.resolve(w[i + 1]);
        if (Array.isArray(second)) { second.forEach((v, k) => widths.set(first + k, doc.resolve(v) as number)); i += 2; }
        else { for (let c = first; c <= Math.min(second as number, first + 0xffff); c++) widths.set(c, doc.resolve(w[i + 2]) as number); i += 3; }
      }
    }
    return { bytes: 2, map, width: (c) => widths.get(c) ?? (typeof dw === 'number' ? dw : 1000) };
  }
  const firstChar = doc.get(dict, 'FirstChar');
  const arr = doc.get(dict, 'Widths');
  return {
    bytes: 1,
    map,
    width: (c) => {
      const v = Array.isArray(arr) && typeof firstChar === 'number' ? doc.resolve(arr[c - firstChar]) : undefined;
      return typeof v === 'number' ? v : 500;
    },
  };
}

type Matrix = [number, number, number, number, number, number];
const mul = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5],
];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

class TextSink {
  readonly lines: string[] = [];
  private line = '';
  private last: { x: number; y: number; size: number } | null = null;
  total = 0;
  unmapped = 0;
  chars = 0;

  glyphs(text: string, x: number, y: number, endX: number, size: number): void {
    if (!text) return;
    const l = this.last;
    if (l) {
      const dy = l.y - y;
      if (Math.abs(dy) > size * 0.5) {
        this.flush();
        if (dy > Math.max(size, l.size) * 1.9 || dy < -size * 2) this.lines.push('');
      } else if (x - l.x > size * 0.18 && !this.line.endsWith(' ') && !text.startsWith(' ')) this.line += ' ';
    }
    this.line += text;
    this.total += text.length;
    if (this.total > MAX_CHARS) throw new Error(PDF_MESSAGES.TOO_LARGE);
    this.last = { x: endX, y, size };
  }
  flush(): void {
    if (this.line.trim()) this.lines.push(this.line.replace(/\s+/g, ' ').trim());
    this.line = '';
  }
  pageBreak(): void {
    this.flush();
    this.lines.push('');
    this.last = null;
  }
}

async function runContent(doc: PdfDoc, content: string, resources: PdfValue | undefined, ctm0: Matrix, sink: TextSink, budget: { tokens: number }, depth: number): Promise<void> {
  const fonts = new Map<string, Font>();
  const lex = new Lexer(content);
  const args: PdfValue[] = [];
  let ctm = ctm0;
  const stack: Matrix[] = [];
  let tm = IDENTITY;
  let tlm = IDENTITY;
  let font: Font | null = null;
  let size = 1;
  let leading = 0;
  let charSpace = 0;
  let wordSpace = 0;
  let scale = 1;

  const num = (i: number): number => (typeof args[i] === 'number' ? (args[i] as number) : 0);
  const moveLine = (tx: number, ty: number) => { tlm = mul([1, 0, 0, 1, tx, ty], tlm); tm = tlm; };
  const advance = (tx: number) => { tm = mul([1, 0, 0, 1, tx, 0], tm); };
  const show = (s: string) => {
    if (!font) return;
    let text = '';
    let width = 0;
    for (let i = 0; i + font.bytes <= s.length; i += font.bytes) {
      const code = codeOf(s.slice(i, i + font.bytes));
      let ch = font.map?.get(code);
      sink.chars++;
      if (ch === undefined) {
        if (font.bytes === 1 && !font.map) ch = String.fromCharCode(code);
        else { sink.unmapped++; ch = ''; }
      }
      text += ch;
      width += (font.width(code) / 1000) * size + charSpace + (font.bytes === 1 && code === 32 ? wordSpace : 0);
    }
    const start = mul(tm, ctm);
    advance(width * scale);
    const end = mul(tm, ctm);
    const unit = Math.hypot(start[2], start[3]) * size;
    sink.glyphs(text.replace(/[\u0000-\u001F]/g, ''), start[4], start[5], end[4], Math.abs(unit) || 1);
  };

  for (;;) {
    const v = lex.next();
    if (v === undefined) break;
    if (++budget.tokens > MAX_TOKENS) throw new Error(PDF_MESSAGES.TOO_LARGE);
    if (!(typeof v === 'object' && v !== null && 'op' in v)) { if (args.length < 64) args.push(v); continue; }
    switch (v.op) {
      case 'q': stack.push(ctm); break;
      case 'Q': ctm = stack.pop() ?? ctm; break;
      case 'cm': ctm = mul([num(0), num(1), num(2), num(3), num(4), num(5)], ctm); break;
      case 'BT': tm = tlm = IDENTITY; break;
      case 'Tf': {
        const name = isName(args[0]) ? args[0].n : '';
        size = num(1);
        let f = fonts.get(name);
        if (!f) { f = await loadFont(doc, doc.get(doc.get(resources, 'Font'), name) ?? undefined); fonts.set(name, f); }
        font = f;
        break;
      }
      case 'Tc': charSpace = num(0); break;
      case 'Tw': wordSpace = num(0); break;
      case 'Tz': scale = num(0) / 100; break;
      case 'TL': leading = num(0); break;
      case 'Td': moveLine(num(0), num(1)); break;
      case 'TD': leading = -num(1); moveLine(num(0), num(1)); break;
      case 'Tm': tm = tlm = [num(0), num(1), num(2), num(3), num(4), num(5)]; break;
      case 'T*': moveLine(0, -leading); break;
      case 'Tj': if (isStr(args[0])) show(args[0].s); break;
      case "'": moveLine(0, -leading); if (isStr(args[0])) show(args[0].s); break;
      case '"': wordSpace = num(0); charSpace = num(1); moveLine(0, -leading); if (isStr(args[2])) show(args[2].s); break;
      case 'TJ':
        if (Array.isArray(args[0])) {
          for (const part of args[0]) {
            if (isStr(part)) show(part.s);
            else if (typeof part === 'number') advance((-part / 1000) * size * scale);
          }
        }
        break;
      case 'Do': {
        if (depth >= 4 || !isName(args[0])) break;
        const xobjects = doc.resolve(doc.get(resources, 'XObject'));
        const ref = isDict(xobjects) ? xobjects.d.get(args[0].n) : undefined;
        const form = doc.resolve(ref);
        const subtype = doc.get(form, 'Subtype');
        if (!isName(subtype) || subtype.n !== 'Form') break;
        const body = await doc.stream(ref);
        const m = doc.get(form, 'Matrix');
        const matrix = Array.isArray(m) && m.length === 6 ? (m as Matrix) : IDENTITY;
        if (body !== null) await runContent(doc, body, doc.get(form, 'Resources') ?? resources, mul(matrix, ctm), sink, budget, depth + 1);
        break;
      }
      case 'BI': { // 인라인 그림은 건너뛴다
        const end = /[\0\t\n\f\r ]EI(?=[\0\t\n\f\r ]|$)/g;
        end.lastIndex = lex.pos;
        lex.pos = end.exec(content) ? end.lastIndex : content.length;
        break;
      }
    }
    args.length = 0;
  }
}

export async function pdfToMarkdown(bytes: Uint8Array): Promise<string> {
  if (bytes.length > MAX_FILE) throw new Error(PDF_MESSAGES.TOO_LARGE);
  const src = latin1(bytes);
  if (!src.slice(0, 1024).includes('%PDF-')) throw new Error(PDF_MESSAGES.BROKEN);
  const doc = new PdfDoc();
  await doc.load(src);
  const pages = doc.pages();
  if (!pages.length) throw new Error(PDF_MESSAGES.BROKEN);
  const sink = new TextSink();
  const budget = { tokens: 0 };
  for (const page of pages) {
    const contents = page.d.get('Contents');
    const list = doc.resolve(contents);
    const refs = Array.isArray(list) ? list : contents === undefined ? [] : [contents];
    let body = '';
    for (const ref of refs) body += `${(await doc.stream(ref)) ?? ''}\n`;
    await runContent(doc, body, page.d.get('Resources'), IDENTITY, sink, budget, 0);
    sink.pageBreak();
  }
  if (sink.chars > 0 && sink.unmapped > sink.chars * 0.1) throw new Error(PDF_MESSAGES.UNMAPPED);
  const text = sink.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim().normalize('NFC');
  if (!text) throw new Error(PDF_MESSAGES.NO_TEXT);
  return text;
}
