import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { NodeCompiler } from '@myriaddreamin/typst-ts-node-compiler';
import { markdownToBlocks, parseInline, xmlText } from '../../src/lib/doc-export/blocks';
import { markdownToDocx } from '../../src/lib/doc-export/docx';
import { markdownToHwpx } from '../../src/lib/doc-export/hwpx';
import { crc32 } from '../../src/lib/doc-export/zip';
import { PDF_MESSAGES, pdfToMarkdown } from '../../src/lib/doc-import/pdf-text';
import { parseLocalOfficeDocument } from '../../src/lib/doc-import';

const SRC = '# 회의록\n\n**결정** 사항 & <검토>\n\n- 하나\n- 둘\n\n| 항목 | 값 |\n| --- | --- |\n| 가 | 1 |';
const latin = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

function pdf(content: string, extra = ''): Uint8Array {
  return latin(
    `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n` +
      `3 0 obj<</Type/Page/Parent 2 0 R/Resources<</Font<</F1 5 0 R>>>>/Contents 4 0 R>>endobj\n` +
      `4 0 obj<</Length ${content.length}>>stream\n${content}\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\n` +
      `trailer<</Root 1 0 R${extra}>>\n%%EOF`,
  );
}

describe('기둥2 블록 나누기', () => {
  it('제목·목록·표·굵게', () => {
    const blocks = markdownToBlocks(SRC);
    expect(blocks.map((b) => b.kind)).toEqual(['heading', 'para', 'item', 'item', 'table']);
    expect(parseInline('a **b** *c* ***d***')).toEqual([
      { text: 'a ' }, { text: 'b', bold: true }, { text: ' ' }, { text: 'c', italic: true }, { text: ' ' }, { text: 'd', bold: true, italic: true },
    ]);
  });
  it('XML 이스케이프와 금지 문자 제거, CRC', () => {
    expect(xmlText('a<b>&"\u0001\uD800c😀')).toBe('a&lt;b&gt;&amp;&quot;c😀');
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
});

describe('기둥2 내보내기 왕복', () => {
  it('.docx: 저장소 가져오기로 다시 읽으면 제목·굵게·목록·표가 남는다', async () => {
    const out = await parseLocalOfficeDocument(new Blob([markdownToDocx(SRC) as BlobPart]), 'a.docx');
    if (!out.ok) throw new Error(JSON.stringify(out));
    expect(out.markdown).toContain('# 회의록');
    expect(out.markdown).toContain('**결정** 사항 & <검토>');
    expect(out.markdown).toContain('- 하나\n- 둘');
    expect(out.markdown).toContain('| 가 | 1 |');
  });
  it('.hwpx: 다시 읽으면 글과 표가 남는다(제목 단계·굵게는 가져오기가 읽지 않음)', async () => {
    const out = await parseLocalOfficeDocument(new Blob([markdownToHwpx(SRC) as BlobPart]), 'a.hwpx');
    if (!out.ok) throw new Error(JSON.stringify(out));
    for (const s of ['회의록', '결정', '사항 & <검토>', '- 하나', '| 가 | 1 |']) expect(out.markdown).toContain(s);
  });
});

describe('기둥2 PDF 글 추출', () => {
  it('저장소의 조판기(Typst)로 만든 한글 PDF를 읽는다', async () => {
    const compiler = NodeCompiler.create({ fontArgs: [{ fontPaths: ['public/fonts'] }] });
    const bytes = compiler.pdf({ mainFileContent: '= 회의록\n\n결정 사항을 정리합니다.\n\n- 하나\n- 둘\n\n#pagebreak()\n둘째 쪽 English 123' });
    const text = await pdfToMarkdown(new Uint8Array(bytes!));
    for (const s of ['회의록', '결정 사항을 정리합니다.', '하나', '둘째 쪽 English 123']) expect(text).toContain(s);
  });
  it('단순 글꼴 PDF: 줄 나눔', async () => {
    await expect(pdfToMarkdown(pdf('BT /F1 12 Tf 72 700 Td (Hello) Tj 0 -14 Td (World \\(1\\)) Tj ET'))).resolves.toBe('Hello\nWorld (1)');
  });
  it('암호·그림뿐·PDF 아님은 안내하고 던진다', async () => {
    await expect(pdfToMarkdown(pdf('BT ET', '/Encrypt 9 0 R'))).rejects.toThrow(PDF_MESSAGES.ENCRYPTED);
    await expect(pdfToMarkdown(pdf('q 1 0 0 1 0 0 cm Q'))).rejects.toThrow(PDF_MESSAGES.NO_TEXT);
    await expect(pdfToMarkdown(latin('not a pdf'))).rejects.toThrow(PDF_MESSAGES.BROKEN);
  });
  it('모듈에 외부 요청 코드가 없고 app.ts에 배선되어 있다', () => {
    for (const f of ['src/lib/doc-import/pdf-text.ts', 'src/ui/export-select.ts', 'src/lib/doc-export/docx.ts', 'src/lib/doc-export/hwpx.ts']) {
      expect(readFileSync(f, 'utf8')).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket/);
    }
    const app = readFileSync('src/ui/app.ts', 'utf8');
    expect(app).toContain('createExportSelect(');
    expect(app).toContain('await pdfToMarkdown(');
  });
});
