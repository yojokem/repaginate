import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SAMPLE_DOCS, SAMPLE_SLUGS } from '../../src/data/samples';
import { markdownToTypst } from '../../src/core/transpile';

// 0196 (1293 운영자 지시): 들어가면 나오는 예문
describe('0196 · 예문', () => {
  it('링크·집계에 쓰는 slug와 판형은 그대로다', () => {
    expect(SAMPLE_DOCS.map((s) => [s.id, s.slug])).toEqual([['2col', 'cheatsheet'], ['outline', 'minutes'], ['report', 'report']]);
    expect([...SAMPLE_SLUGS]).toEqual(['cheatsheet', 'minutes', 'report']);
  });

  it('코드·개발 용어가 없고, 첫 예문은 제목·목록·표·인용을 모두 보여 준다', () => {
    for (const s of SAMPLE_DOCS) {
      expect(s.markdown).not.toContain('`');
      expect(s.markdown).not.toMatch(/HTTP|REST|API|JSON|WASM|서버|배포|렌더|조판|스프린트/i);
      expect(markdownToTypst(s.markdown).length).toBeGreaterThan(20);
    }
    for (const re of [/^# /m, /^## /m, /^- /m, /^1\. /m, /^\|---/m, /^> /m, /\*\*/]) expect(SAMPLE_DOCS[0].markdown).toMatch(re);
  });

  it('PDF 글꼴에 있는 글자만 쓴다(없으면 네모로 찍힌다 · 1292)', () => {
    const py = readFileSync('scripts/fonts/build-subset.py', 'utf8');
    const block = py.slice(py.indexOf('UNICODES = ('), py.indexOf('# RFN'));
    const ranges = [...block.matchAll(/U\+([0-9A-F]+)(?:-([0-9A-F]+))?/g)].map((m) => [parseInt(m[1], 16), parseInt(m[2] ?? m[1], 16)]);
    const bad = [...SAMPLE_DOCS.map((s) => s.markdown).join('')].filter((c) => c !== '\n' && !ranges.some(([a, b]) => c.codePointAt(0)! >= a && c.codePointAt(0)! <= b));
    expect(bad).toEqual([]);
  });
});
