// 0154 (1043 P0-1): .docx 가져오기 로컬 어댑터. 제목·굵게·목록·표·각주·링크 주소 글자 + 매크로·위장 거부.
import { deflateRawSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseLocalOfficeDocument } from '../../src/lib/doc-import';
import { isOfficeImportName } from '../../src/ui/office-import';

const enc = new TextEncoder();

function zip(files: Array<[string, string]>): Uint8Array {
  const local: Uint8Array[] = [];
  const cd: Uint8Array[] = [];
  let off = 0;
  for (const [name, text] of files) {
    const nb = enc.encode(name);
    const raw = enc.encode(text);
    const pay = new Uint8Array(deflateRawSync(raw));
    const h = new Uint8Array(30 + nb.length);
    const v = new DataView(h.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); v.setUint16(8, 8, true);
    v.setUint32(18, pay.length, true); v.setUint32(22, raw.length, true); v.setUint16(26, nb.length, true);
    h.set(nb, 30);
    local.push(h, pay);
    const c = new Uint8Array(46 + nb.length);
    const cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 8, true); cv.setUint32(20, pay.length, true); cv.setUint32(24, raw.length, true); cv.setUint16(28, nb.length, true);
    cv.setUint32(42, off, true);
    c.set(nb, 46);
    cd.push(c);
    off += h.length + pay.length;
  }
  const cdSize = cd.reduce((a, c) => a + c.length, 0);
  const e = new Uint8Array(22);
  const ev = new DataView(e.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true); ev.setUint32(16, off, true);
  const out = new Uint8Array(off + cdSize + 22);
  let p = 0;
  for (const x of [...local, ...cd, e]) { out.set(x, p); p += x.length; }
  return out;
}

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const CT = (main = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml') =>
  `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${main}"/></Types>`;
const STYLES = `<w:styles ${W}><w:style w:type="paragraph" w:styleId="1"><w:name w:val="heading 1"/></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/></w:style></w:styles>`;
const NUMBERING = `<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`;
const FOOTNOTES = `<w:footnotes ${W}><w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:t>---</w:t></w:r></w:p></w:footnote><w:footnote w:id="1"><w:p><w:r><w:t>출처는 2026 보고서</w:t></w:r></w:p></w:footnote></w:footnotes>`;
const RELS = `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId9" Type="hyperlink" Target="https://example.com/a" TargetMode="External"/></Relationships>`;
const li = (num: string, ilvl: string, t: string) => `<w:p><w:pPr><w:numPr><w:ilvl w:val="${ilvl}"/><w:numId w:val="${num}"/></w:numPr></w:pPr><w:r><w:t>${t}</w:t></w:r></w:p>`;
const DOC = `<w:document ${W}><w:body>
<w:p><w:pPr><w:pStyle w:val="1"/></w:pPr><w:r><w:t>연간 보고서</w:t></w:r></w:p>
<w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>개요</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">매출이 </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>20%</w:t></w:r><w:r><w:t xml:space="preserve"> 늘었다</w:t></w:r><w:r><w:footnoteReference w:id="1"/></w:r><w:r><w:t>.</w:t></w:r></w:p>
<w:p><w:r><w:rPr><w:i/></w:rPr><w:t>기울임</w:t></w:r><w:r><w:t xml:space="preserve"> 그리고 </w:t></w:r><w:hyperlink r:id="rId9"><w:r><w:t>링크</w:t></w:r></w:hyperlink><w:del><w:r><w:t>지운글</w:t></w:r></w:del></w:p>
${li('1', '0', '사과')}${li('1', '1', '풋사과')}${li('2', '0', '첫째')}
<w:tbl><w:tr><w:tc><w:p><w:r><w:t>항목</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>값</w:t></w:r></w:p></w:tc></w:tr>
<w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p><w:r><w:t>합계 a|b</w:t></w:r></w:p></w:tc></w:tr>
<w:tr><w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p><w:r><w:t>이어짐</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>3</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
<w:sectPr/></w:body></w:document>`;

const good = () =>
  zip([
    ['[Content_Types].xml', CT()],
    ['word/document.xml', DOC],
    ['word/styles.xml', STYLES],
    ['word/numbering.xml', NUMBERING],
    ['word/footnotes.xml', FOOTNOTES],
    ['word/_rels/document.xml.rels', RELS],
  ]);

describe('0154 .docx import adapter', () => {
  it('extracts headings, bold/italic, lists, table, footnote and link text locally', async () => {
    const res = await parseLocalOfficeDocument(good(), '보고서.docx');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.format).toBe('docx');
    expect(res.externalRelCount).toBe(1);
    const md = res.markdown;
    expect(md).toContain('# 연간 보고서');
    expect(md).toContain('## 개요');
    expect(md).toContain('매출이 **20%** 늘었다^[출처는 2026 보고서].');
    expect(md).toContain('*기울임* 그리고 링크 (https://example.com/a)');
    expect(md).not.toContain('지운글');
    expect(md).not.toContain('---\n');
    expect(md).toContain('- 사과\n  - 풋사과\n1. 첫째');
    expect(md).toContain('| 항목 | 값 |\n| --- | --- |\n| 합계 a/b |  |\n|  | 3 |');
    expect(res.typst.length).toBeGreaterThan(0);
  });

  it('rejects macro content type, vbaProject, missing document part and non-zip bytes', async () => {
    const macro = zip([['[Content_Types].xml', CT('application/vnd.ms-word.document.macroEnabled.main+xml')], ['word/document.xml', DOC]]);
    expect(await parseLocalOfficeDocument(macro, 'm.docx')).toMatchObject({ ok: false, errorCode: 'UNSUPPORTED_BROWSER' });
    const vba = zip([['[Content_Types].xml', CT()], ['word/document.xml', DOC], ['word/vbaProject.bin', 'x']]);
    expect(await parseLocalOfficeDocument(vba, 'v.docx')).toMatchObject({ ok: false, errorCode: 'UNSUPPORTED_BROWSER' });
    const noDoc = zip([['[Content_Types].xml', CT()]]);
    expect(await parseLocalOfficeDocument(noDoc, 'n.docx')).toMatchObject({ ok: false, errorCode: 'SYNTAX_PARSE_ERROR' });
    const ole = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]);
    expect(await parseLocalOfficeDocument(ole, 'enc.docx')).toMatchObject({ ok: false, errorCode: 'SYNTAX_PARSE_ERROR' });
    expect(await parseLocalOfficeDocument(good(), 'x.docm')).toMatchObject({ ok: false, errorCode: 'UNSUPPORTED_BROWSER' });
  });

  it('keeps the space between adjacent bold runs split by Word (MED-1100-1)', async () => {
    const b = (x: string) => `<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${x}</w:t></w:r>`;
    const doc = `<w:document ${W}><w:body><w:p>${b('Hello ')}${b('world')}</w:p><w:p>${b('매출 ')}${b('증가')}<w:r><w:t xml:space="preserve"> 확인</w:t></w:r></w:p></w:body></w:document>`;
    const res = await parseLocalOfficeDocument(zip([['[Content_Types].xml', CT()], ['word/document.xml', doc]]), 's.docx');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.markdown).toContain('**Hello world**');
    expect(res.markdown).toContain('**매출 증가** 확인');
  });

  it('unsafe external link targets become no text (S-8)', async () => {
    const bad = RELS.replace('https://example.com/a', 'javascript:alert(1)');
    const z = zip([['[Content_Types].xml', CT()], ['word/document.xml', DOC], ['word/_rels/document.xml.rels', bad]]);
    const res = await parseLocalOfficeDocument(z, 'b.docx');
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.markdown).not.toContain('javascript');
  });

  it('is wired into the open-file input as a free office import', () => {
    expect(isOfficeImportName('Report.DOCX')).toBe(true);
    expect(isOfficeImportName('a.docm')).toBe(false);
    const src = readFileSync(new URL('../../src/ui/app.ts', import.meta.url), 'utf8');
    expect(src).toContain("fileInput.accept = '.rpage,.md,.txt,.html,.htm,.hwpx,.pptx,.hwp,.docx,.pdf'; // 0139·0140·0154·0172 · 기둥2 PDF");
    const mod = readFileSync(new URL('../../src/lib/doc-import/docx-parser.ts', import.meta.url), 'utf8');
    expect(mod).not.toMatch(/innerHTML|fetch\(|isPro|eval\(/);
  });
});
