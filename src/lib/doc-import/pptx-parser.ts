import { normalizePasteMarkdown } from '../../normalizePaste';
import {
  DocImportSecurityError,
  PPTX_SAFE_DEFAULTS,
  type DocImportOptions,
  type ExternalRelationshipNote,
} from './types';
import type { GuardedZipArchive } from './zip-guard';
import type { ParsedDocBody } from './hwpx-parser';
import {
  collectDescendantsByLocalName,
  collectXmlText,
  findChildrenByLocalName,
  inspectExternalRelsXml,
  parseGuardedXml,
  type XmlElement,
} from './xml-guard';

const SLIDE_ENTRY_RE = /^ppt\/slides\/slide(\d+)\.xml$/i;

/**
 * S-8: pptx-browser 연동 또는 로컬 파싱 시 외부 Google Fonts / 외부 fetch 활성화 시도를 원천 거부한다.
 */
export function assertSafePptxOptions(options: DocImportOptions): typeof PPTX_SAFE_DEFAULTS {
  if (
    options.allowExternalFonts === true ||
    options.loadGoogleFonts === true ||
    options.allowExternalFetch === true
  ) {
    throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-8');
  }
  return PPTX_SAFE_DEFAULTS;
}

function validatePptxContentTypes(contentTypesRoot: XmlElement): void {
  let hasPresentationPart = false;
  const elements = [
    ...findChildrenByLocalName(contentTypesRoot, 'Override'),
    ...findChildrenByLocalName(contentTypesRoot, 'Default'),
  ];
  for (const el of elements) {
    const ct = (el.attrs['ContentType'] ?? '').toLowerCase();
    // S-10: 매크로 포함 .pptm / .ppsm 콘텐츠 타입 위장 즉시 거부
    if (ct.includes('macroenabled') || ct.includes('vba')) {
      throw new DocImportSecurityError('UNSUPPORTED_BROWSER', 'S-10');
    }
    if (ct.includes('presentationml')) {
      hasPresentationPart = true;
    }
  }
  if (!hasPresentationPart) {
    throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
  }
}

function detectPlaceholderKind(spEl: XmlElement): 'title' | 'subtitle' | 'body' {
  for (const ph of collectDescendantsByLocalName(spEl, 'ph')) {
    const t = (ph.attrs['type'] ?? '').toLowerCase();
    if (t === 'title' || t === 'ctrtitle') return 'title';
    if (t === 'subtitle') return 'subtitle';
  }
  return 'body';
}

function extractParagraphTextWithSafeExternalRels(
  pEl: XmlElement,
  externalRels: ReadonlyMap<string, ExternalRelationshipNote>,
): string {
  const textParts: string[] = [];
  for (const child of pEl.children) {
    if (typeof child === 'string') continue;
    if (child.localName === 'br') {
      textParts.push(' ');
      continue;
    }
    const runs = child.localName === 't' ? [child] : collectDescendantsByLocalName(child, 't');
    const chunk = runs.map((t) => collectXmlText(t)).join('');
    if (chunk) {
      let decorated = chunk;
      for (const hlink of collectDescendantsByLocalName(child, 'hlinkClick')) {
        const rid = hlink.attrs['r:id'] ?? hlink.attrs['id'] ?? '';
        const ext = externalRels.get(rid);
        if (ext && ext.safeTargetText && ext.safeTargetText !== '[외부 참조 생략]') {
          decorated = `${chunk} (${ext.safeTargetText})`;
        }
      }
      textParts.push(decorated);
    }
  }
  return textParts.join('').replace(/\s+/g, ' ').trim();
}

function renderPptxTable(
  tblEl: XmlElement,
  externalRels: ReadonlyMap<string, ExternalRelationshipNote>,
): string {
  const trNodes = findChildrenByLocalName(tblEl, 'tr');
  if (trNodes.length === 0) return '';

  const rows: string[][] = [];
  for (const tr of trNodes) {
    const rowCells: string[] = [];
    for (const tc of findChildrenByLocalName(tr, 'tc')) {
      const hMerge = tc.attrs['hMerge'] === '1' || tc.attrs['hMerge'] === 'true';
      const vMerge = tc.attrs['vMerge'] === '1' || tc.attrs['vMerge'] === 'true';
      if (hMerge) {
        // gridSpan에서 이미 빈 열을 채웠으므로 중복 열 추가 건너뜀
        continue;
      }
      const text = vMerge
        ? ''
        : collectDescendantsByLocalName(tc, 'p')
            .map((p) => extractParagraphTextWithSafeExternalRels(p, externalRels))
            .filter(Boolean)
            .join(' ')
            .replace(/\|/g, '/')
            .trim();

      const gridSpan = Math.min(16, Math.max(1, Number.parseInt(tc.attrs['gridSpan'] ?? '1', 10) || 1));
      rowCells.push(text);
      for (let k = 1; k < gridSpan; k++) rowCells.push('');
    }
    if (rowCells.length > 0) rows.push(rowCells);
  }

  if (rows.length === 0) return '';
  const colCount = Math.max(1, ...rows.map((r) => r.length));
  const formatRow = (r: string[]) => {
    const padded = r.slice(0, colCount);
    while (padded.length < colCount) padded.push('');
    return `| ${padded.join(' | ')} |`;
  };

  return [
    formatRow(rows[0]),
    `| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`,
    ...rows.slice(1).map(formatRow),
  ].join('\n');
}

/**
 * 187-클로드B S-2~S-10 · #458 · 231-피클 AC-1:
 * 검증된 GuardedZipArchive 위에서 .pptx 슬라이드 제목·계층 불릿·표를 로컬 추출한다 (외부 폰트·외부 rels 요청 0).
 */
export async function parsePptxArchive(
  zip: GuardedZipArchive,
  options: DocImportOptions = {},
): Promise<ParsedDocBody> {
  const safeConfig = assertSafePptxOptions(options);

  if (!zip.hasEntry('[Content_Types].xml')) {
    throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
  }
  const contentTypesXml = await zip.extractTextPart('[Content_Types].xml');
  validatePptxContentTypes(parseGuardedXml(contentTypesXml, options.limits));

  const slideEntries = zip
    .listEntries()
    .map((e) => {
      const m = e.name.match(SLIDE_ENTRY_RE);
      return m ? { name: e.name, index: Number.parseInt(m[1], 10) } : null;
    })
    .filter((x): x is { name: string; index: number } => x !== null)
    .sort((a, b) => a.index - b.index);

  if (slideEntries.length === 0) {
    throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
  }

  // S-8: 모든 .rels 파트에서 외부 참조를 정적 검사만 수행 (자동 fetch 0)
  let externalRelCount = 0;
  const slideRelsMap = new Map<number, Map<string, ExternalRelationshipNote>>();
  for (const entry of zip.listEntries()) {
    if (!entry.name.endsWith('.rels')) continue;
    const relXml = await zip.extractTextPart(entry.name);
    const extMap = inspectExternalRelsXml(relXml, options.limits);
    externalRelCount += extMap.size;
    const slideRelMatch = entry.name.match(/^ppt\/slides\/_rels\/slide(\d+)\.xml\.rels$/i);
    if (slideRelMatch) {
      slideRelsMap.set(Number.parseInt(slideRelMatch[1], 10), extMap);
    }
  }

  const validatedParts = new Map<string, string>();
  validatedParts.set('[Content_Types].xml', contentTypesXml);
  const slideTrees: Array<{ index: number; tree: XmlElement }> = [];

  for (const slide of slideEntries) {
    const xmlText = await zip.extractTextPart(slide.name);
    const tree = parseGuardedXml(xmlText, options.limits);
    validatedParts.set(slide.name, xmlText);
    slideTrees.push({ index: slide.index, tree });
  }

  // pptx-browser (Zero-Dep MIT) 어댑터 연동 시 외부 폰트 API 잠금(PPTX_SAFE_DEFAULTS) 상태로만 위임
  if (options.pptxAdapter) {
    const rawMd = await options.pptxAdapter.parsePptxParts(validatedParts, safeConfig);
    return {
      markdown: normalizePasteMarkdown(rawMd),
      sectionCount: slideEntries.length,
      externalRelCount,
    };
  }

  const slideBlocks: string[] = [];

  for (const { index, tree } of slideTrees) {
    const extRels = slideRelsMap.get(index) ?? new Map<string, ExternalRelationshipNote>();
    let slideTitle = '';
    const bodyLines: string[] = [];

    for (const sp of collectDescendantsByLocalName(tree, 'sp')) {
      const kind = detectPlaceholderKind(sp);
      const txBody = findChildrenByLocalName(sp, 'txBody')[0];
      if (!txBody) continue;

      for (const p of findChildrenByLocalName(txBody, 'p')) {
        const line = extractParagraphTextWithSafeExternalRels(p, extRels);
        if (!line) continue;

        if (kind === 'title' && !slideTitle) {
          slideTitle = line;
        } else if (kind === 'subtitle') {
          bodyLines.push(`*${line}*`);
        } else {
          const pPr = findChildrenByLocalName(p, 'pPr')[0];
          const lvl = Math.min(3, Math.max(0, Number.parseInt(pPr?.attrs['lvl'] ?? '0', 10) || 0));
          bodyLines.push(`${'  '.repeat(lvl)}- ${line}`);
        }
      }
    }

    for (const tbl of collectDescendantsByLocalName(tree, 'tbl')) {
      const tblMd = renderPptxTable(tbl, extRels);
      if (tblMd) {
        bodyLines.push('');
        bodyLines.push(tblMd);
      }
    }

    const heading = slideTitle ? `## 슬라이드 ${index}: ${slideTitle}` : `## 슬라이드 ${index}`;
    const sectionText = bodyLines.length > 0 ? `${heading}\n\n${bodyLines.join('\n')}` : heading;
    slideBlocks.push(sectionText);
  }

  return {
    markdown: normalizePasteMarkdown(slideBlocks.join('\n\n')),
    sectionCount: slideEntries.length,
    externalRelCount,
  };
}
