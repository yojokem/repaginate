import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { importOfficeFile, OFFICE_IMPORT_MESSAGES } from '../../src/ui/office-import';

const blob = new Blob(['x']);

describe('0148 OBS-1066-1 import size/ratio rejection notice', () => {
  it('INPUT_TOO_LARGE from the import guard becomes a notice-only archive message', async () => {
    const out = await importOfficeFile(blob, 'bomb.hwpx', async () => ({ ok: false, errorCode: 'INPUT_TOO_LARGE', safeMessage: '한 번에 64 KB(65,536 B)까지만 조판할 수 있어요.' }) as never);
    expect(out).toEqual({ ok: false, code: 'INPUT_TOO_LARGE', message: OFFICE_IMPORT_MESSAGES.TOO_LARGE, noticeOnly: true });
    expect(OFFICE_IMPORT_MESSAGES.TOO_LARGE).not.toContain('64 KB');
  });

  it('other failures keep the toast path (no noticeOnly)', async () => {
    const out = await importOfficeFile(blob, 'a.pptx', async () => ({ ok: false, errorCode: 'SYNTAX_PARSE_ERROR', safeMessage: 'x' }) as never);
    expect(out).toEqual({ ok: false, code: 'SYNTAX_PARSE_ERROR', message: 'x' });
    expect('noticeOnly' in out).toBe(false);
  });

  it('app.ts routes noticeOnly to showNotice (no TRUNCATE_64K button)', () => {
    const src = readFileSync(new URL('../../src/ui/app.ts', import.meta.url), 'utf8');
    expect(src).toContain('if (out.noticeOnly) showNotice(out.message);');
    expect(src).toContain('else showToast(out.code, out.message);');
  });
});
