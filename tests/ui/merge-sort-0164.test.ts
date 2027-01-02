import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createMergeController, MERGE_MESSAGES } from '../../src/ui/merge-panel';

function setup() {
  return createMergeController({
    getIsPro: () => true,
    getPreset: () => 'report',
    getLayout: () => undefined,
    getHf: () => undefined,
    download: () => undefined,
  });
}

describe('0164 merge list: sort by name in one click', () => {
  it('restores name order (numbers by size) after manual moves', () => {
    const ctl = setup();
    ctl.add([{ name: '2.md', text: 'b' }, { name: '10.md', text: 'c' }, { name: '1.md', text: 'a' }]);
    expect(ctl.items().map((d) => d.name)).toEqual(['1.md', '2.md', '10.md']);
    ctl.down(0); // 2 1 10
    ctl.up(2); // 2 10 1
    expect(ctl.items().map((d) => d.name)).toEqual(['2.md', '10.md', '1.md']);
    expect(ctl.sortByName()).toBe(MERGE_MESSAGES.SORTED);
    expect(ctl.items().map((d) => d.name)).toEqual(['1.md', '2.md', '10.md']);
  });
  it('says already sorted and keeps the list when nothing changes', () => {
    const ctl = setup();
    expect(ctl.sortByName()).toBe(MERGE_MESSAGES.ALREADY_SORTED);
    ctl.add([{ name: 'a.md', text: 'A' }, { name: 'b.md', text: 'B' }]);
    const before = ctl.items();
    expect(ctl.sortByName()).toBe(MERGE_MESSAGES.ALREADY_SORTED);
    expect(ctl.items()).toBe(before);
  });
  it('keeps texts with their names and later arrivals sort into place', () => {
    const ctl = setup();
    ctl.add([{ name: 'b.md', text: 'B' }]);
    ctl.add([{ name: 'a.md', text: 'A' }]); // b a (new files go to the end)
    expect(ctl.sortByName()).toBe(MERGE_MESSAGES.SORTED);
    expect(ctl.items().map((d) => `${d.name}:${d.text}`)).toEqual(['a.md:A', 'b.md:B']);
  });
  it('panel wires the button, disables it under 2 items and reports the message', () => {
    const src = readFileSync(new URL('../../src/ui/merge-panel.ts', import.meta.url), 'utf8');
    expect(src).toContain("const sortBtn = btn('이름순 정렬', '파일 이름순으로 다시 정렬');");
    expect(src).toContain('sortBtn.disabled = items.length < 2;');
    expect(src).toContain('report(ctl.sortByName());');
    expect(src).not.toMatch(/[\u2013\u2014]/);
  });
});
