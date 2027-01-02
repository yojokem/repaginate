import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { importOfficeFile, isOfficeImportName, OFFICE_IMPORT_MESSAGES } from '../../src/ui/office-import';
import type { DocImportResult } from '../../src/lib/doc-import/types';

const blob = new Blob(['x']);
const ok = (markdown: string): DocImportResult =>
  ({ ok: true, format: 'hwpx', markdown, typst: '', sectionCount: 1, externalRelCount: 0, metrics: {} }) as unknown as DocImportResult;

describe('0139 office import wiring', () => {
  it('accepts .hwpx, .pptx and (0140) .hwp names (case-insensitive), not .ppt/.pptm', () => {
    expect(isOfficeImportName('A.HWPX')).toBe(true);
    expect(isOfficeImportName('deck.pptx')).toBe(true);
    expect(isOfficeImportName('a.hwp')).toBe(true); // 0140
    for (const n of ['a.ppt', 'a.pptm', 'a.md', 'a.rpage']) expect(isOfficeImportName(n)).toBe(false);
  });

  it('success returns markdown and a done message with the file name', async () => {
    const out = await importOfficeFile(blob, '보고서.hwpx', async () => ok('# 제목\n\n본문'));
    expect(out).toEqual({ ok: true, markdown: '# 제목\n\n본문', message: OFFICE_IMPORT_MESSAGES.DONE('보고서.hwpx') });
  });

  it('parser failure keeps its catalog code and safe message', async () => {
    // 0148: INPUT_TOO_LARGE는 전용 안내로 바뀌므로 다른 코드로 보존 동작을 확인한다.
    const out = await importOfficeFile(blob, 'a.pptx', async () => ({ ok: false, errorCode: 'COMPILE_TIMEOUT', safeMessage: 'slow' }));
    expect(out).toEqual({ ok: false, code: 'COMPILE_TIMEOUT', message: 'slow' });
  });

  it('empty body is a failure with the EMPTY message', async () => {
    const out = await importOfficeFile(blob, 'a.hwpx', async () => ok('  \n '));
    expect(out).toEqual({ ok: false, code: 'SYNTAX_PARSE_ERROR', message: OFFICE_IMPORT_MESSAGES.EMPTY });
  });

  it('app.ts wires the worker parser into the open-file input', () => {
    const src = readFileSync(new URL('../../src/ui/app.ts', import.meta.url), 'utf8');
    expect(src).toContain("fileInput.accept = '.rpage,.md,.txt,.html,.htm,.hwpx,.pptx,.hwp,.docx,.pdf'; // 0139·0140·0154·0172 · 기둥2 PDF");
    expect(src).toContain('parseLocalOfficeDocumentInWorker(f, n, { truncateToTypstLimit: true, hwpxAdapter: createHwp5Adapter() })');
    expect(src).toContain('if (isOfficeImportName(file.name)) {');
    const mod = readFileSync(new URL('../../src/ui/office-import.ts', import.meta.url), 'utf8');
    expect(mod).not.toMatch(/innerHTML|fetch\(|indexedDB|localStorage/);
  });
});
