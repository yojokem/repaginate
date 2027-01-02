import { afterEach, describe, expect, it, vi } from 'vitest';
import { importOfficeFile, OFFICE_IMPORT_MESSAGES } from '../../src/ui/office-import';

// 0161 OBS-1114-2: 매크로·암호 거부를 사유대로 안내만 한다(버튼 없음 · 원고 무터치는 app.ts 기존 경로).
const ole2 = new Blob([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0])]);
const zip = new Blob([new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0])]);
const fail = (errorCode: string) => async () => ({ ok: false, errorCode, safeMessage: 'catalog' }) as never;

describe('0161 import rejection reason copy', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('macro rejection (UNSUPPORTED_BROWSER on a capable browser) becomes a notice-only macro message', async () => {
    const out = await importOfficeFile(zip, 'vba.docx', fail('UNSUPPORTED_BROWSER'));
    expect(out).toEqual({ ok: false, code: 'UNSUPPORTED_BROWSER', message: OFFICE_IMPORT_MESSAGES.MACRO, noticeOnly: true });
  });

  it('a truly missing DecompressionStream keeps the browser toast', async () => {
    vi.stubGlobal('DecompressionStream', undefined);
    const out = await importOfficeFile(zip, 'a.docx', fail('UNSUPPORTED_BROWSER'));
    expect(out).toEqual({ ok: false, code: 'UNSUPPORTED_BROWSER', message: 'catalog' });
  });

  it('OLE2-wrapped .docx/.pptx/.hwpx parse failure becomes a notice-only locked message', async () => {
    for (const n of ['encrypted.docx', 'x.PPTX', 'y.hwpx']) {
      const out = await importOfficeFile(ole2, n, fail('SYNTAX_PARSE_ERROR'));
      expect(out).toEqual({ ok: false, code: 'SYNTAX_PARSE_ERROR', message: OFFICE_IMPORT_MESSAGES.LOCKED, noticeOnly: true });
    }
  });

  it('.hwp (OLE2 by design) and non-OLE2 parse failures keep the toast path', async () => {
    expect(await importOfficeFile(ole2, 'a.hwp', fail('SYNTAX_PARSE_ERROR'))).toEqual({ ok: false, code: 'SYNTAX_PARSE_ERROR', message: 'catalog' });
    expect(await importOfficeFile(zip, 'a.docx', fail('SYNTAX_PARSE_ERROR'))).toEqual({ ok: false, code: 'SYNTAX_PARSE_ERROR', message: 'catalog' });
  });

  it('copy is plain, says the draft is kept, no dashes', () => {
    for (const m of [OFFICE_IMPORT_MESSAGES.MACRO, OFFICE_IMPORT_MESSAGES.LOCKED]) {
      expect(m).toMatch(/원고는 그대로/);
      expect(m).not.toMatch(/[\u2013\u2014]/);
    }
  });
});
