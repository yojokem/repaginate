import { readFileSync, readdirSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { SAMPLE_DOCS } from '../../src/data/samples';
import { buildDocumentIR, irToMarkdown } from '../../src/ir/build';
import { markdownToBlocks, parseInlines, blocksToMarkdown } from '../../src/ir/markdown';
import { parseDocumentIR, IR_LIMITS } from '../../src/ir/validate';
import { IR_VERSION } from '../../src/ir/types';
import type { ZoneDef } from '../../src/lib/zones';

const META = { id: 'doc1', title: '시험', language: 'ko' as const, createdAt: '2027-01-02T00:00:00Z', updatedAt: '2027-01-02T00:00:00Z' };

describe('0190 축2 IR v2 골격 (ARCHITECTURE-v2 §3)', () => {
  it('1. 인라인: 굵게·기울임·코드·링크·각주 · 위험 주소는 글자로 강등', () => {
    expect(parseInlines('가 **굵게** *기울임* `코드` [링크](https://a.b) ^[각주]')).toEqual([
      { text: '가 ' },
      { text: '굵게', marks: ['bold'] },
      { text: ' ' },
      { text: '기울임', marks: ['italic'] },
      { text: ' ' },
      { text: '코드', marks: ['code'] },
      { text: ' ' },
      { text: '링크', marks: ['link'], href: 'https://a.b' },
      { text: ' ' },
      { text: '각주', marks: ['footnote'] },
    ]);
    expect(parseInlines('[x](javascript:alert(1))')).toEqual([{ text: 'x)' }]);
  });

  it('2. 블록: 제목·문단·목록(체크·깊이)·표(정렬)·인용·코드·수평선·쪽 나눔', () => {
    const md = [
      '# 제목',
      '',
      '문단 첫 줄',
      '이어짐',
      '',
      '- [x] 끝냄',
      '  - 안쪽',
      '',
      '1. 하나',
      '2. 둘',
      '',
      '| 이름 | 값 |',
      '|:---|---:|',
      '| a | 1 |',
      '',
      '> 인용',
      '',
      '```ts',
      'const a = 1; // **굵게 아님**',
      '```',
      '',
      '---',
      '<!-- pagebreak -->',
    ].join('\n');
    const blocks = markdownToBlocks(md);
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'list', 'list', 'table', 'quote', 'code', 'rule', 'pagebreak']);
    expect(blocks[1].inlines).toEqual([{ text: '문단 첫 줄 이어짐' }]);
    expect(blocks[2].items).toEqual([
      { inlines: [{ text: '끝냄' }], checked: true, depth: 0 },
      { inlines: [{ text: '안쪽' }], depth: 1 },
    ]);
    expect(blocks[3].ordered).toBe(true);
    expect(blocks[4].align).toEqual(['left', 'right']);
    expect(blocks[6]).toMatchObject({ code: 'const a = 1; // **굵게 아님**', lang: 'ts' });
    expect(new Set(blocks.map((b) => b.id)).size).toBe(blocks.length);
  });

  it('3. 왕복 안정: 샘플 3종 md → IR → md → IR 이 같다(content.md 기준)', () => {
    for (const s of SAMPLE_DOCS) {
      const ir1 = buildDocumentIR({ markdown: s.markdown, meta: META });
      const md2 = irToMarkdown(ir1);
      const ir2 = buildDocumentIR({ markdown: md2, meta: META });
      expect(ir2.zones.map((z) => z.blocks.map(({ id: _id, ...rest }) => rest))).toEqual(
        ir1.zones.map((z) => z.blocks.map(({ id: _id, ...rest }) => rest)),
      );
      expect(irToMarkdown(ir2)).toBe(md2);
    }
  });

  it('4. 표 칸 안 | 와 특수 글자도 왕복된다', () => {
    const blocks = markdownToBlocks('| a \\| b | **c** |\n|---|---|\n| 1 | 2 |');
    expect(blocks[0].rows?.[0][0]).toEqual([{ text: 'a | b' }]);
    const again = markdownToBlocks(blocksToMarkdown(blocks));
    expect(again[0].rows).toEqual(blocks[0].rows);
  });

  it('5. 구역: 명시 구역 + 구역 밖 본문은 암묵 구역 · 순서·잠금·AI·단 수 옮김', () => {
    const md = '머리말\n\n## 본론\n본문\n\n꼬리말';
    const start = md.indexOf('## 본론');
    const end = md.indexOf('꼬리말') - 2;
    const zones: ZoneDef[] = [{ id: 'z1', kind: 'callout', range: { start, end }, label: '본론', locked: true, aiEdit: true, style: { columns: 2 } }];
    const ir = buildDocumentIR({ markdown: md, zones, meta: META });
    expect(ir.irVersion).toBe(IR_VERSION);
    expect(ir.zones.map((z) => [z.id, z.explicit, z.order])).toEqual([
      ['body-0', false, 0],
      ['z1', true, 1],
      ['body-1', false, 2],
    ]);
    expect(ir.zones[1]).toMatchObject({ name: '본론', mode: 'callout', locked: true, aiAllowed: true, layout: { columns: 2 } });
    expect(ir.zones[1].blocks[0]).toMatchObject({ type: 'heading', level: 2 });
  });

  it('6. 검증: 버전 불일치 거부 · 모르는 키·블록 버림 · 위험 링크 강등 · 값 범위 고정', () => {
    expect(parseDocumentIR({ irVersion: 1 }).ok).toBe(false);
    expect(parseDocumentIR(null).ok).toBe(false);
    const r = parseDocumentIR({
      irVersion: 2,
      evil: 'x',
      meta: { id: '../x', title: 'T\u0000', language: 'fr', createdAt: 'nope' },
      pageSetup: { size: 'Tabloid', marginMm: 999, orientation: 'landscape' },
      styles: { defaults: { fontPt: 500, lineHeight: 2 } },
      zones: [
        {
          id: 'a',
          order: 2,
          mode: 'weird',
          locked: 'yes',
          range: { from: 5, to: 1 },
          layout: { columns: 9, columnGapMm: 100, typographyOverride: { fontPt: 12, junk: 1 } },
          blocks: [
            { type: 'script', inlines: [] },
            { id: 'ok', type: 'paragraph', inlines: [{ text: 'x', marks: ['link', 'blink'], href: 'javascript:1' }], onclick: 'x' },
          ],
        },
        { id: 'a', order: 1, blocks: [{ type: 'heading', level: 9, inlines: [{ text: 'h' }] }] },
      ],
    });
    expect(r.ok).toBe(true);
    const ir = r.ir!;
    expect(Object.keys(ir)).toEqual(['irVersion', 'meta', 'pageSetup', 'styles', 'headerFooter', 'zones']);
    expect(ir.meta).toMatchObject({ id: 'doc', title: 'T', language: 'ko', createdAt: '1970-01-01T00:00:00.000Z' });
    expect(ir.pageSetup).toEqual({ size: 'A4', orientation: 'landscape', marginMm: 20 });
    expect(ir.styles.defaults.fontPt).toBe(10);
    expect(ir.styles.defaults.lineHeight).toBe(2);
    // order 1인 두 번째 구역(중복 id는 새 id)이 앞으로 온다
    expect(ir.zones.map((z) => [z.id, z.order])).toEqual([
      ['a-1', 0],
      ['a', 1],
    ]);
    const za = ir.zones[1];
    expect(za).toMatchObject({ mode: 'markdown', locked: false, range: { from: 5, to: 5 }, layout: { columns: 1, columnGapMm: 5, typographyOverride: { fontPt: 12 } } });
    expect(za.blocks).toEqual([{ id: 'ok', type: 'paragraph', inlines: [{ text: 'x' }] }]);
    expect(ir.zones[0].blocks[0]).toMatchObject({ type: 'heading', level: 1 });
    expect(r.issues.map((i) => i.reason)).toEqual(expect.arrayContaining(['unknown-block', 'unsafe-link']));
  });

  it('7. 검증 상한: 구역 64 · 표 200행 · 글자 예산', () => {
    const many = parseDocumentIR({ irVersion: 2, zones: Array.from({ length: 100 }, (_, i) => ({ id: `z${i}`, blocks: [] })) });
    expect(many.ir!.zones).toHaveLength(IR_LIMITS.zones);
    expect(many.issues.some((i) => i.reason === 'zones-cut')).toBe(true);
    const big = parseDocumentIR({
      irVersion: 2,
      zones: [{ id: 't', blocks: [{ type: 'table', rows: Array.from({ length: 300 }, () => [[{ text: 'a' }]]) }] }],
    });
    expect(big.ir!.zones[0].blocks[0].rows).toHaveLength(IR_LIMITS.tableRows);
    const huge = parseDocumentIR({
      irVersion: 2,
      zones: [{ id: 'h', blocks: Array.from({ length: 3 }, () => ({ type: 'code', code: 'x'.repeat(600_000) })) }],
    });
    const total = huge.ir!.zones[0].blocks.reduce((s, b) => s + (b.code?.length ?? 0), 0);
    expect(total).toBe(IR_LIMITS.textChars);
  });

  it('8. IR 모듈은 DOM·네트워크·저장소·새 의존성 0', () => {
    const src = readdirSync('src/ir').map((f) => readFileSync(`src/ir/${f}`, 'utf8')).join('\n');
    expect(src).not.toMatch(/\bdocument\.(?:create|get|query|body|cookie|write)|\bwindow\.|fetch\(|localStorage|indexedDB|innerHTML|eval\(|new Function/);
    expect(src.match(/^import .* from '([^']+)'/gm)?.every((l) => /from '\.\.?\//.test(l))).toBe(true);
  });
});
