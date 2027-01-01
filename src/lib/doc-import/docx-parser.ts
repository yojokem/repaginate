// 0154 (1043 P0-1): .docx(Word) 가져오기 로컬 어댑터. 무료 100% · 게이트 없음 · .rpage schema 0 · deps 0.
// 기존 zip-guard(S-2) + xml-guard(S-3~S-6) 정본을 그대로 재사용한다. 외부 참조는 주소 글자만 남긴다(S-8, 자동 fetch 0).
// 옮기는 것: 제목(Heading 1~6 · Title) · 굵게/기울임 · 글머리/번호 목록(단계 포함) · 표(가로 병합) · 각주(인라인 ^[...]) · 링크 주소 글자.
import { normalizePasteMarkdown } from '../../normalizePaste';
import { DocImportSecurityError, type DocImportOptions, type ExternalRelationshipNote } from './types';
import type { GuardedZipArchive } from './zip-guard';
import type { ParsedDocBody } from './hwpx-parser';
import {
  collectDescendantsByLocalName,
  findChildrenByLocalName,
  inspectExternalRelsXml,
  parseGuardedXml,
  type XmlElement,
} from './xml-guard';

const DOCUMENT_PART = 'word/document.xml';

/** 네임스페이스 접두사와 상관없이 로컬 이름으로 속성을 읽는다(w:val · val). */
function attr(el: XmlElement | undefined, local: string): string {
  if (!el) return '';
  for (const [k, v] of Object.entries(el.attrs)) {
    if (k === local || k.endsWith(`:${local}`)) return v;
  }
  return '';
}

function child(el: XmlElement | undefined, local: string): XmlElement | undefined {
  return el ? findChildrenByLocalName(el, local)[0] : undefined;
}

function validateDocxContentTypes(root: XmlElement): void {
  let hasMain = false;
  for (const el of [...findChildrenByLocalName(root, 'Override'), ...findChildrenByLocalName(root, 'Default')]) {
    const ct = (el.attrs['ContentType'] ?? '').toLowerCase();
    // S-10: 매크로 포함 .docm 위장 즉시 거부
    if (ct.includes('macroenabled') || ct.includes('vba')) throw new DocImportSecurityError('UNSUPPORTED_BROWSER', 'S-10');
    if (ct.includes('wordprocessingml.document.main')) hasMain = true;
  }
  if (!hasMain) throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
}

/** styles.xml: styleId -> 제목 단계(1~6). "heading N" · "Title" · outlineLvl을 읽는다. */
export function buildDocxHeadingMap(stylesRoot: XmlElement | null): Map<string, number> {
  const map = new Map<string, number>();
  if (!stylesRoot) return map;
  for (const st of findChildrenByLocalName(stylesRoot, 'style')) {
    if (attr(st, 'type') !== 'paragraph') continue;
    const id = attr(st, 'styleId');
    if (!id) continue;
    const name = attr(child(st, 'name'), 'val').trim().toLowerCase();
    const m = /^heading\s*([1-6])$/.exec(name);
    let level = m ? Number(m[1]) : name === 'title' ? 1 : 0;
    if (!level) {
      const ol = attr(child(child(st, 'pPr'), 'outlineLvl'), 'val');
      const n = Number.parseInt(ol, 10);
      if (Number.isFinite(n) && n >= 0 && n <= 5) level = n + 1;
    }
    if (level) map.set(id, level);
  }
  return map;
}

/** numbering.xml: numId -> ilvl -> 번호 목록인가(true) 글머리인가(false). */
export function buildDocxNumberingMap(numRoot: XmlElement | null): Map<string, Map<number, boolean>> {
  const out = new Map<string, Map<number, boolean>>();
  if (!numRoot) return out;
  const abstract = new Map<string, Map<number, boolean>>();
  for (const an of findChildrenByLocalName(numRoot, 'abstractNum')) {
    const levels = new Map<number, boolean>();
    for (const lvl of findChildrenByLocalName(an, 'lvl')) {
      const il = Number.parseInt(attr(lvl, 'ilvl'), 10) || 0;
      const fmt = attr(child(lvl, 'numFmt'), 'val').toLowerCase();
      levels.set(il, fmt !== '' && fmt !== 'bullet' && fmt !== 'none');
    }
    abstract.set(attr(an, 'abstractNumId'), levels);
  }
  for (const num of findChildrenByLocalName(numRoot, 'num')) {
    const a = abstract.get(attr(child(num, 'abstractNumId'), 'val'));
    if (a) out.set(attr(num, 'numId'), a);
  }
  return out;
}

interface DocxCtx {
  headings: Map<string, number>;
  numbering: Map<string, Map<number, boolean>>;
  links: ReadonlyMap<string, ExternalRelationshipNote>;
  footnotes: Map<string, string>;
}

function onOff(el: XmlElement | undefined): boolean {
  if (!el) return false;
  const v = attr(el, 'val').toLowerCase();
  return v === '' || (v !== '0' && v !== 'false' && v !== 'none');
}

function runText(r: XmlElement, ctx: DocxCtx): string {
  let s = '';
  for (const c of r.children) {
    if (typeof c === 'string') continue;
    if (c.localName === 't') s += c.children.filter((x): x is string => typeof x === 'string').join('');
    else if (c.localName === 'tab') s += ' ';
    else if (c.localName === 'br' || c.localName === 'cr') s += ' ';
    else if (c.localName === 'footnoteReference') {
      const note = ctx.footnotes.get(attr(c, 'id'));
      if (note) s += `^[${note.replace(/[[\]]/g, '')}]`;
    }
  }
  return s;
}

function decorate(text: string, rPr: XmlElement | undefined): string {
  if (!text.trim()) return text;
  const b = onOff(child(rPr, 'b'));
  const i = onOff(child(rPr, 'i'));
  if (!b && !i) return text;
  const lead = /^\s*/.exec(text)?.[0] ?? '';
  const trail = /\s*$/.exec(text)?.[0] ?? '';
  const core = text.trim().replace(/\*/g, '');
  if (!core) return text;
  const mark = b && i ? '***' : b ? '**' : '*';
  return `${lead}${mark}${core}${mark}${trail}`;
}

/** 한 문단의 글(굵게·기울임·링크 주소·각주 포함). */
function paragraphInline(p: XmlElement, ctx: DocxCtx, plain = false): string {
  const parts: string[] = [];
  const visit = (el: XmlElement) => {
    for (const c of el.children) {
      if (typeof c === 'string') continue;
      if (c.localName === 'r') {
        const t = runText(c, ctx);
        parts.push(plain ? t : decorate(t, child(c, 'rPr')));
      } else if (c.localName === 'hyperlink') {
        const before = parts.length;
        visit(c);
        const ext = ctx.links.get(attr(c, 'id'));
        if (ext && ext.safeTargetText !== '[외부 참조 생략]' && parts.length > before) parts.push(` (${ext.safeTargetText})`);
      } else if (c.localName === 'ins' || c.localName === 'smartTag' || c.localName === 'sdt' || c.localName === 'sdtContent' || c.localName === 'fldSimple') {
        visit(c);
      }
      // del(지운 글) · pPr · 그림(drawing)은 옮기지 않는다
    }
  };
  visit(p);
  return parts.join('').replace(/\s+/g, ' ').replace(/\*\*(\s*)\*\*/g, '$1').trim(); // MED-1100-1: 인접 굵게 run 경계 공백 보존
}

function renderParagraph(p: XmlElement, ctx: DocxCtx): string {
  const pPr = child(p, 'pPr');
  const styleId = attr(child(pPr, 'pStyle'), 'val');
  let level = ctx.headings.get(styleId) ?? 0;
  if (!level) {
    const m = /^heading([1-6])$/i.exec(styleId);
    if (m) level = Number(m[1]);
    else if (/^title$/i.test(styleId)) level = 1;
  }
  if (!level) {
    const ol = Number.parseInt(attr(child(pPr, 'outlineLvl'), 'val'), 10);
    if (Number.isFinite(ol) && ol >= 0 && ol <= 5) level = ol + 1;
  }
  const text = paragraphInline(p, ctx, level > 0);
  if (!text) return '';
  if (level) return `${'#'.repeat(level)} ${text}`;
  const numPr = child(pPr, 'numPr');
  if (numPr) {
    const numId = attr(child(numPr, 'numId'), 'val');
    if (numId && numId !== '0') {
      const ilvl = Math.min(3, Math.max(0, Number.parseInt(attr(child(numPr, 'ilvl'), 'val'), 10) || 0));
      const ordered = ctx.numbering.get(numId)?.get(ilvl) ?? false;
      return `${'  '.repeat(ilvl)}${ordered ? '1.' : '-'} ${text}`;
    }
  }
  return text;
}

function renderTable(tbl: XmlElement, ctx: DocxCtx): string {
  const rows: string[][] = [];
  for (const tr of findChildrenByLocalName(tbl, 'tr')) {
    const cells: string[] = [];
    for (const tc of findChildrenByLocalName(tr, 'tc')) {
      const tcPr = child(tc, 'tcPr');
      const vm = child(tcPr, 'vMerge');
      const cont = vm !== undefined && attr(vm, 'val') !== 'restart';
      const text = cont
        ? ''
        : collectDescendantsByLocalName(tc, 'p')
            .map((p) => paragraphInline(p, ctx))
            .filter(Boolean)
            .join(' ')
            .replace(/\|/g, '/')
            .trim();
      cells.push(text);
      const span = Math.min(16, Math.max(1, Number.parseInt(attr(child(tcPr, 'gridSpan'), 'val'), 10) || 1));
      for (let k = 1; k < span; k++) cells.push('');
    }
    if (cells.length) rows.push(cells);
  }
  if (!rows.length) return '';
  const cols = Math.max(1, ...rows.map((r) => r.length));
  const fmt = (r: string[]) => {
    const x = r.slice(0, cols);
    while (x.length < cols) x.push('');
    return `| ${x.join(' | ')} |`;
  };
  return [fmt(rows[0]), `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`, ...rows.slice(1).map(fmt)].join('\n');
}

async function readOptional(zip: GuardedZipArchive, name: string, options: DocImportOptions): Promise<XmlElement | null> {
  if (!zip.hasEntry(name)) return null;
  return parseGuardedXml(await zip.extractTextPart(name), options.limits);
}

/**
 * 0154: 검증된 GuardedZipArchive 위에서 .docx 본문을 로컬 추출한다(외부 폰트·외부 rels 요청 0).
 */
export async function parseDocxArchive(zip: GuardedZipArchive, options: DocImportOptions = {}): Promise<ParsedDocBody> {
  if (!zip.hasEntry('[Content_Types].xml') || !zip.hasEntry(DOCUMENT_PART)) {
    throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
  }
  validateDocxContentTypes(parseGuardedXml(await zip.extractTextPart('[Content_Types].xml'), options.limits));
  if (zip.hasEntry('word/vbaProject.bin')) throw new DocImportSecurityError('UNSUPPORTED_BROWSER', 'S-10');

  // S-8: 모든 .rels 외부 참조 정적 검사만(자동 fetch 0)
  let externalRelCount = 0;
  let links: ReadonlyMap<string, ExternalRelationshipNote> = new Map();
  for (const e of zip.listEntries()) {
    if (!e.name.endsWith('.rels')) continue;
    const m = inspectExternalRelsXml(await zip.extractTextPart(e.name), options.limits);
    externalRelCount += m.size;
    if (e.name === 'word/_rels/document.xml.rels') links = m;
  }

  const ctx: DocxCtx = {
    headings: buildDocxHeadingMap(await readOptional(zip, 'word/styles.xml', options)),
    numbering: buildDocxNumberingMap(await readOptional(zip, 'word/numbering.xml', options)),
    links,
    footnotes: new Map(),
  };
  const fnRoot = await readOptional(zip, 'word/footnotes.xml', options);
  if (fnRoot) {
    for (const fn of findChildrenByLocalName(fnRoot, 'footnote')) {
      const type = attr(fn, 'type');
      if (type && type !== 'normal') continue; // separator · continuationSeparator 제외
      const text = findChildrenByLocalName(fn, 'p')
        .map((p) => paragraphInline(p, { ...ctx, footnotes: new Map() }, true))
        .filter(Boolean)
        .join(' ')
        .trim();
      if (text) ctx.footnotes.set(attr(fn, 'id'), text);
    }
  }

  const doc = parseGuardedXml(await zip.extractTextPart(DOCUMENT_PART), options.limits);
  const body = child(doc, 'body');
  if (!body) throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');

  const blocks: string[] = [];
  let prevList = false;
  const pushBlock = (el: XmlElement) => {
    if (el.localName === 'p') {
      const line = renderParagraph(el, ctx);
      if (!line) return;
      const isList = /^\s*(?:-|1\.)\s/.test(line);
      if (isList && prevList) blocks[blocks.length - 1] += `\n${line}`;
      else blocks.push(line);
      prevList = isList;
    } else if (el.localName === 'tbl') {
      const t = renderTable(el, ctx);
      if (t) blocks.push(t);
      prevList = false;
    } else if (el.localName === 'sdt' || el.localName === 'sdtContent' || el.localName === 'customXml') {
      for (const c of el.children) if (typeof c !== 'string') pushBlock(c);
    }
  };
  for (const c of body.children) if (typeof c !== 'string') pushBlock(c);

  return {
    markdown: normalizePasteMarkdown(blocks.join('\n\n')),
    sectionCount: 1,
    externalRelCount,
  };
}
