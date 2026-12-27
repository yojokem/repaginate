import { normalizePasteMarkdown } from '../../normalizePaste';
import {
  DocImportSecurityError,
  type DocImportOptions,
} from './types';
import type { GuardedZipArchive } from './zip-guard';
import {
  collectDescendantsByLocalName,
  collectXmlText,
  findChildrenByLocalName,
  inspectExternalRelsXml,
  parseGuardedXml,
  type XmlElement,
} from './xml-guard';

const HWPX_MIMETYPE_RE = /^application\/(hwp\+zip|haansofthwp-xml|vnd\.hancom\.hwpx)/i;
const SECTION_ENTRY_RE = /^Contents\/section(\d+)\.xml$/i;
const RELS_ENTRY_RE = /(^|\/)_rels\/.+\.rels$/i;

export interface ParsedDocBody {
  markdown: string;
  sectionCount: number;
  externalRelCount: number;
}

function assertNotEncryptedOrDistributionHwpx(root: XmlElement): void {
  // S-10: META-INF/manifest.xml 또는 header.xml 내 암호화·배포용 제한 플래그 거부
  const visit = (el: XmlElement) => {
    const low = el.localName.toLowerCase();
    if (low === 'encryption-data' || low === 'encryption' || low === 'drm') {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
    }
    if (low === 'distribute' || low === 'distribution') {
      const flag = (el.attrs['value'] ?? el.attrs['enable'] ?? '1').toLowerCase();
      if (flag !== '0' && flag !== 'false') {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
      }
    }
    for (const [k, v] of Object.entries(el.attrs)) {
      const kl = k.toLowerCase();
      if ((kl === 'distribute' || kl === 'encrypted') && v !== '0' && v.toLowerCase() !== 'false') {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
      }
    }
    for (const c of el.children) {
      if (typeof c !== 'string') visit(c);
    }
  };
  visit(root);
}

/**
 * 234-제미나이 J-1 병합 셀 대응:
 * HWPX <hp:tbl> 의 <hp:cellAddr colAddr rowAddr> 및 <hp:cellSpan colSpan rowSpan> 정보를 2차원 격자로 복원하여
 * 병합 셀로 인한 열 밀림 없이 GFM 마크다운 표로 변환한다.
 */
function renderHwpxTable(tblEl: XmlElement): string {
  const trNodes = findChildrenByLocalName(tblEl, 'tr');
  if (trNodes.length === 0) return '';

  const declaredCols = Number.parseInt(tblEl.attrs['colCnt'] ?? '0', 10) || 0;
  const grid: Map<number, Map<number, string>> = new Map();
  const occupied: Set<string> = new Set();
  let maxRow = 0;
  let maxCol = declaredCols;

  const setCell = (r: number, c: number, val: string) => {
    let rowMap = grid.get(r);
    if (!rowMap) {
      rowMap = new Map();
      grid.set(r, rowMap);
    }
    rowMap.set(c, val);
    occupied.add(`${r}:${c}`);
    if (r + 1 > maxRow) maxRow = r + 1;
    if (c + 1 > maxCol) maxCol = c + 1;
  };

  trNodes.forEach((tr, rowFallbackIdx) => {
    let autoCol = 0;
    for (const tc of findChildrenByLocalName(tr, 'tc')) {
      const addr = findChildrenByLocalName(tc, 'cellAddr')[0];
      const span = findChildrenByLocalName(tc, 'cellSpan')[0];

      let r = addr ? Number.parseInt(addr.attrs['rowAddr'] ?? '', 10) : Number.NaN;
      let c = addr ? Number.parseInt(addr.attrs['colAddr'] ?? '', 10) : Number.NaN;

      if (!Number.isFinite(r) || r < 0) r = rowFallbackIdx;
      if (!Number.isFinite(c) || c < 0) {
        while (occupied.has(`${r}:${autoCol}`)) autoCol++;
        c = autoCol;
      }

      const colSpan = Math.min(16, Math.max(1, Number.parseInt(span?.attrs['colSpan'] ?? '1', 10) || 1));
      const rowSpan = Math.min(64, Math.max(1, Number.parseInt(span?.attrs['rowSpan'] ?? '1', 10) || 1));

      const cellParagraphs = collectDescendantsByLocalName(tc, 't')
        .map((t) => collectXmlText(t).trim())
        .filter(Boolean);
      const cellText = cellParagraphs.join(' ').replace(/\s+/g, ' ').replace(/\|/g, '/').trim();

      for (let dr = 0; dr < rowSpan; dr++) {
        for (let dc = 0; dc < colSpan; dc++) {
          setCell(r + dr, c + dc, dr === 0 && dc === 0 ? cellText : '');
        }
      }
      autoCol = c + colSpan;
    }
  });

  if (maxRow === 0 || maxCol === 0) return '';

  const rows: string[] = [];
  for (let r = 0; r < maxRow; r++) {
    const rowMap = grid.get(r);
    const cells: string[] = [];
    for (let c = 0; c < maxCol; c++) {
      cells.push(rowMap?.get(c) ?? '');
    }
    rows.push(`| ${cells.join(' | ')} |`);
    if (r === 0) {
      rows.push(`| ${Array.from({ length: maxCol }, () => '---').join(' | ')} |`);
    }
  }
  return rows.join('\n');
}

function extractParagraphBlocks(
  pEl: XmlElement,
  footnotes: string[],
): string[] {
  const blocks: string[] = [];
  const inlineParts: string[] = [];

  const walkRunChild = (node: XmlElement) => {
    if (node.localName === 'tbl') {
      const tblMd = renderHwpxTable(node);
      if (tblMd) blocks.push(tblMd);
      return;
    }
    if (node.localName === 'footNote' || node.localName === 'endNote') {
      const noteTexts = collectDescendantsByLocalName(node, 't')
        .map((t) => collectXmlText(t).trim())
        .filter(Boolean);
      if (noteTexts.length > 0) {
        footnotes.push(noteTexts.join(' '));
        inlineParts.push(`[각주 ${footnotes.length}]`);
      }
      return;
    }
    if (node.localName === 't') {
      inlineParts.push(collectXmlText(node));
      return;
    }
    if (node.localName === 'lineBreak') {
      inlineParts.push('\n');
      return;
    }
    for (const child of node.children) {
      if (typeof child !== 'string') walkRunChild(child);
    }
  };

  for (const child of pEl.children) {
    if (typeof child !== 'string') walkRunChild(child);
  }

  const paragraphText = inlineParts
    .join('')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');

  if (paragraphText) {
    blocks.unshift(paragraphText);
  }
  return blocks;
}

/**
 * 187-클로드B S-2~S-10 · 231-피클 AC-1:
 * 검증된 GuardedZipArchive 위에서 .hwpx (KS X 6101 OWPML) 본문·병합 표·각주를 로컬 추출한다.
 */
export async function parseHwpxArchive(
  zip: GuardedZipArchive,
  options: DocImportOptions = {},
): Promise<ParsedDocBody> {
  // S-10: mimetype 존재 시 HWPX MIME 일치 검증
  if (zip.hasEntry('mimetype')) {
    const mime = (await zip.extractTextPart('mimetype', 1024)).trim();
    if (!HWPX_MIMETYPE_RE.test(mime)) {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
    }
  }

  // S-10: 암호화·배포용 문서 플래그 사전 차단
  if (zip.hasEntry('META-INF/manifest.xml')) {
    const manifestXml = await zip.extractTextPart('META-INF/manifest.xml');
    assertNotEncryptedOrDistributionHwpx(parseGuardedXml(manifestXml, options.limits));
  }
  if (zip.hasEntry('Contents/header.xml')) {
    const headerXml = await zip.extractTextPart('Contents/header.xml');
    assertNotEncryptedOrDistributionHwpx(parseGuardedXml(headerXml, options.limits));
  }

  // S-8: 모든 .rels 외부 참조는 자동 요청 없이 평문 카운트만 수행
  let externalRelCount = 0;
  for (const entry of zip.listEntries()) {
    if (RELS_ENTRY_RE.test(entry.name) || entry.name.endsWith('.rels')) {
      const relXml = await zip.extractTextPart(entry.name);
      const extMap = inspectExternalRelsXml(relXml, options.limits);
      externalRelCount += extMap.size;
    }
  }

  const sectionEntries = zip
    .listEntries()
    .map((e) => {
      const m = e.name.match(SECTION_ENTRY_RE);
      return m ? { name: e.name, index: Number.parseInt(m[1], 10) } : null;
    })
    .filter((x): x is { name: string; index: number } => x !== null)
    .sort((a, b) => a.index - b.index);

  if (sectionEntries.length === 0) {
    throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
  }

  const validatedSectionParts = new Map<string, string>();
  const sectionTrees: XmlElement[] = [];

  for (const sec of sectionEntries) {
    const xmlText = await zip.extractTextPart(sec.name);
    const tree = parseGuardedXml(xmlText, options.limits);
    validatedSectionParts.set(sec.name, xmlText);
    sectionTrees.push(tree);
  }

  // ssabro/hwpxjs 호환 외부 어댑터가 주입된 경우, S-2~S-6·S-10 검증을 통과한 파트만 전달
  if (options.hwpxAdapter?.parseHwpxParts) {
    const rawMd = await options.hwpxAdapter.parseHwpxParts(validatedSectionParts);
    return {
      markdown: normalizePasteMarkdown(rawMd),
      sectionCount: sectionEntries.length,
      externalRelCount,
    };
  }

  const docBlocks: string[] = [];
  const footnotes: string[] = [];

  for (const secTree of sectionTrees) {
    const topParagraphs = findChildrenByLocalName(secTree, 'p');
    const targetParagraphs =
      topParagraphs.length > 0 ? topParagraphs : collectDescendantsByLocalName(secTree, 'p');

    for (const p of targetParagraphs) {
      // 표 내부 셀의 하위 <hp:p>가 중복 출력되지 않도록 직계 섹션 문단 우선 처리
      if (topParagraphs.length > 0) {
        docBlocks.push(...extractParagraphBlocks(p, footnotes));
      } else {
        const text = collectDescendantsByLocalName(p, 't')
          .map((t) => collectXmlText(t).trim())
          .filter(Boolean)
          .join(' ');
        if (text) docBlocks.push(text);
      }
    }
  }

  if (footnotes.length > 0) {
    docBlocks.push('---');
    footnotes.forEach((fn, idx) => {
      docBlocks.push(`- [각주 ${idx + 1}] ${fn}`);
    });
  }

  return {
    markdown: normalizePasteMarkdown(docBlocks.join('\n\n')),
    sectionCount: sectionEntries.length,
    externalRelCount,
  };
}
