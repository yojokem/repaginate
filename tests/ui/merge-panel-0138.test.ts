import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createMergeController, isMergeableName, MERGE_MESSAGES } from '../../src/ui/merge-panel';
import { mergeDocuments, MAX_MERGE_FILES, MERGE_FAIL_MESSAGES } from '../../src/lib/merge-docs';

function setup(isPro = true) {
  const state = { isPro, downloads: [] as { json: string; fileName: string }[] };
  const ctl = createMergeController({
    getIsPro: () => state.isPro,
    getPreset: () => 'report',
    getLayout: () => undefined,
    getHf: () => undefined,
    download: (json, fileName) => state.downloads.push({ json, fileName }),
    now: () => new Date('2027-01-01T00:00:00Z'),
  });
  return { state, ctl };
}

describe('0138 merge panel controller', () => {
  it('Free: add and export refuse with NOT_PRO and download nothing', () => {
    const { state, ctl } = setup(false);
    expect(ctl.add([{ name: 'a.md', text: 'x' }])).toBe(MERGE_MESSAGES.NOT_PRO);
    expect(ctl.items()).toEqual([]);
    expect(ctl.exportBook()).toBe(MERGE_MESSAGES.NOT_PRO);
    expect(state.downloads).toEqual([]);
  });
  it('add sorts new files by name, skips other extensions, replaces same name', () => {
    const { ctl } = setup();
    expect(ctl.add([{ name: '10.md', text: 'b' }, { name: '2.md', text: 'a' }, { name: 'x.pdf', text: 'p' }])).toBe(MERGE_MESSAGES.SKIPPED);
    expect(ctl.items().map((d) => d.name)).toEqual(['2.md', '10.md']);
    expect(ctl.add([{ name: '2.md', text: 'new' }])).toBe(MERGE_MESSAGES.ADDED(1));
    expect(ctl.items().map((d) => `${d.name}:${d.text}`)).toEqual(['10.md:b', '2.md:new']);
    expect(isMergeableName('a.TXT')).toBe(true);
  });
  it('user order is kept in preview and in the exported book', () => {
    const { state, ctl } = setup();
    ctl.add([{ name: 'a.md', text: 'A' }, { name: 'b.md', text: 'B' }, { name: 'c.md', text: 'C' }]);
    expect(ctl.up(2)).toBe(true); // a c b
    expect(ctl.up(0)).toBe(false);
    expect(ctl.down(2)).toBe(false);
    expect(ctl.preview().chapters).toEqual(['a', 'c', 'b']);
    expect(ctl.remove(0)).toBe(true); // c b
    expect(ctl.exportBook()).toBe(MERGE_MESSAGES.DONE(2));
    expect(state.downloads).toHaveLength(1);
    expect(state.downloads[0].fileName).toBe('repaginate-book-20270101.rpage');
    const md: string = JSON.parse(state.downloads[0].json).markdown ?? state.downloads[0].json;
    expect(md.indexOf('# c')).toBeLessThan(md.indexOf('# b'));
  });
  it('too many and empty lists give messages and no download', () => {
    const { state, ctl } = setup();
    expect(ctl.exportBook()).toBe(MERGE_MESSAGES.EMPTY_LIST);
    ctl.add(Array.from({ length: MAX_MERGE_FILES + 1 }, (_, i) => ({ name: `${i}.md`, text: 'x' })));
    expect(ctl.preview().message).toBe(MERGE_FAIL_MESSAGES['too-many']);
    expect(ctl.exportBook()).toBe(MERGE_FAIL_MESSAGES['too-many']);
    expect(state.downloads).toEqual([]);
    expect(ctl.clear()).toBe(MERGE_MESSAGES.CLEARED);
    expect(ctl.items()).toEqual([]);
  });
  it('mergeDocuments default order stays by name', () => {
    const r = mergeDocuments([{ name: 'b.md', text: 'B' }, { name: 'a.md', text: 'A' }]);
    expect(r.ok && r.chapters).toEqual(['a', 'b']);
    const g = mergeDocuments([{ name: 'b.md', text: 'B' }, { name: 'a.md', text: 'A' }], { order: 'given' });
    expect(g.ok && g.chapters).toEqual(['b', 'a']);
  });
  it('wiring: app.ts mounts the panel behind gate.isPro, syncs on license, no innerHTML', () => {
    const app = readFileSync(new URL('../../src/ui/app.ts', import.meta.url), 'utf8');
    expect(app).toContain('getIsPro: () => gate.isPro,\n      getPreset');
    expect(app).toContain('header.insertBefore(mergePanel.el, themeToggle.el);');
    expect(app).toContain('mergePanel.sync(); // 0138');
    const src = readFileSync(new URL('../../src/ui/merge-panel.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/innerHTML|fetch\(|indexedDB|localStorage/);
    expect(src).toContain('el.hidden = true;');
  });
});
