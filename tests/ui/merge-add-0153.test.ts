import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  MERGE_MESSAGES,
  createMergeController,
  mergeAddMessage,
  mergeReportMessage,
} from '../../src/ui/merge-panel';

const src = readFileSync(new URL('../../src/ui/merge-panel.ts', import.meta.url), 'utf8');

const ctlFor = (isPro: boolean) =>
  createMergeController({
    getIsPro: () => isPro,
    getPreset: () => 'default' as never,
    getLayout: () => undefined,
    getHf: () => undefined,
    download: () => {},
  });

describe('0153 non-Pro sees NOT_PRO even when only oversized files were picked (LOW-1093-2)', () => {
  it('non-Pro + no readable inputs -> NOT_PRO', () => {
    expect(mergeAddMessage([], false, () => 'x')).toBe(MERGE_MESSAGES.NOT_PRO);
  });
  it('Pro + no readable inputs -> empty (TOO_BIG alone stays)', () => {
    expect(mergeAddMessage([], true, () => 'x')).toBe('');
    expect(mergeReportMessage(mergeAddMessage([], true, () => 'x'), 1)).toBe(MERGE_MESSAGES.TOO_BIG(1));
  });
  it('inputs present -> delegates to add', () => {
    const c = ctlFor(true);
    expect(mergeAddMessage([{ name: 'a.md', text: '# A' }], true, c.add)).toBe(MERGE_MESSAGES.ADDED(1));
  });
  it('non-Pro oversized-only report leads with NOT_PRO', () => {
    const msg = mergeReportMessage(mergeAddMessage([], false, ctlFor(false).add), 2);
    expect(msg.startsWith(MERGE_MESSAGES.NOT_PRO)).toBe(true);
  });
  it('change handler is wired through mergeAddMessage', () => {
    expect(src).toContain('const msg = mergeAddMessage(inputs, deps.getIsPro(), ctl.add);');
    expect(src).not.toContain("const msg = inputs.length ? ctl.add(inputs) : '';");
  });
});
