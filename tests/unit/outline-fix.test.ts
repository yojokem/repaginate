import { describe, it, expect } from 'vitest';
import { extractOutline, outlineToHtml } from '../../src/core/outline';

describe('outline 325 fixes', () => {
  it('MED-325-1: slug 충돌 없이 유일', () => {
    const ids = extractOutline('# a\n# a\n# a-1\n# a-1\n# a').map((x) => x.id);
    expect(ids).toEqual(['a', 'a-1', 'a-1-1', 'a-1-2', 'a-2']);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('LOW-325-2: 단계 건너뛰기·깊은 첫 제목에도 <ul><ul> 없음', () => {
    for (const md of ['# A\n### B\n## C', '### A\n# B', '## A\n###### B\n# C']) {
      const html = outlineToHtml(extractOutline(md));
      expect(html).not.toMatch(/<ul><ul>/);
      expect((html.match(/<ul>/g) ?? []).length).toBe((html.match(/<\/ul>/g) ?? []).length);
      expect((html.match(/<li>/g) ?? []).length).toBe((html.match(/<\/li>/g) ?? []).length);
    }
  });
  it('LOW-325-3: 65,000자 제목도 빠르게 처리', () => {
    for (const md of ['# ' + '['.repeat(65000), '# ' + '`'.repeat(65000), '# ' + ' '.repeat(65000) + 'x']) {
      const t = performance.now();
      extractOutline(md);
      expect(performance.now() - t).toBeLessThan(500);
    }
  });
  it('LOW-325-4: 닫는 # 만 있으면 빈 제목, \\# 이스케이프 해제', () => {
    expect(extractOutline('# ###\n## ##')).toHaveLength(0);
    expect(extractOutline('# \\# 번호 \\*별\\*').map((x) => x.text)).toEqual(['# 번호 *별*']);
  });
});
