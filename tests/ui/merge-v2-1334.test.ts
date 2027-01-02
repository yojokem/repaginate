import { describe, expect, it } from 'vitest';
import { exportMergedBook } from '../../src/lib/merge-docs';
import { isRpageZip, parseRpageV2 } from '../../src/lib/rpage-v2';
import { mergedBookToV2 } from '../../src/ui/merge-panel';

describe('1334 병합본 v2 저장', () => {
  it('ZIP(v2)로 만들고 다시 열면 원문·판형·머리글이 같다', async () => {
    const r = exportMergedBook([{ name: '1.md', text: '# 가\n\n본문' }, { name: '2.md', text: '# 나' }], {
      preset: 'book',
      hf: { header: '머리글' },
      order: 'given',
    });
    if (!r.ok) throw new Error(r.reason);
    const bytes = await mergedBookToV2(r.json);
    expect(isRpageZip(bytes)).toBe(true);
    const back = await parseRpageV2(bytes);
    const v1 = JSON.parse(r.json);
    expect(back.markdown).toBe(v1.markdown);
    expect(back.preset).toBe('book');
    expect(back.hf).toEqual(v1.hf);
  });
});
