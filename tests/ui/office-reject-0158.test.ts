import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { isOfficeImportName, isRejectedOfficeName, OFFICE_IMPORT_MESSAGES, OFFICE_REJECT_EXTS } from '../../src/ui/office-import';
import { ERROR_CATALOG } from '../../src/lib/errors';

// 0158 MED-1114-1: .docm 등은 일반 텍스트 가져오기로 폴스루하지 않고 거부, 기존 원고 보존.
describe('0158 office reject', () => {
  it('rejects macro and legacy binary office names (case, spaces)', () => {
    for (const n of ['macro.docm', ' A.DOCM ', 'x.pptm', 'x.ppsm', 'x.ppt', 'x.doc', 'x.xlsm', 'x.dotm']) {
      expect(isRejectedOfficeName(n)).toBe(true);
    }
    expect(OFFICE_REJECT_EXTS).toContain('.docm');
  });

  it('keeps the 7 accepted extensions untouched', () => {
    for (const n of ['a.rpage', 'a.md', 'a.txt', 'a.hwpx', 'a.pptx', 'a.hwp', 'a.docx']) {
      expect(isRejectedOfficeName(n)).toBe(false);
    }
    for (const n of ['a.hwpx', 'a.pptx', 'a.hwp', 'a.docx']) expect(isOfficeImportName(n)).toBe(true);
  });

  it('app.ts checks reject before office and text paths, without touching textarea', () => {
    const src = readFileSync(new URL('../../src/ui/app.ts', import.meta.url), 'utf8');
    const h = src.indexOf("fileInput.addEventListener('change'");
    const body = src.slice(h, src.indexOf('wipeBtn.addEventListener', h));
    const r = body.indexOf('if (isRejectedOfficeName(file.name)) {');
    expect(r).toBeGreaterThan(0);
    expect(r).toBeLessThan(body.indexOf('if (isOfficeImportName(file.name)) {'));
    expect(r).toBeLessThan(body.indexOf('await importLocalFile(file)'));
    const block = body.slice(r, body.indexOf('}', r));
    expect(block).toContain("showToast('UNSUPPORTED_BROWSER', OFFICE_IMPORT_MESSAGES.REJECTED)");
    expect(block).toContain('return;');
    expect(block).not.toMatch(/textarea|triggerCompile|saveDraft/);
    expect(src).toContain("fileInput.accept = '.rpage,.md,.txt,.html,.htm,.hwpx,.pptx,.hwp,.docx,.pdf'; // 0139·0140·0154·0172 · 기둥2 PDF");
  });

  it('uses an existing catalog code and plain copy', () => {
    expect(ERROR_CATALOG.UNSUPPORTED_BROWSER).toBeDefined();
    expect(OFFICE_IMPORT_MESSAGES.REJECTED).toMatch(/원고는 그대로/);
    expect(OFFICE_IMPORT_MESSAGES.REJECTED).not.toMatch(/[\u2013\u2014]/);
  });
});
