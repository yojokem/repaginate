import { inflateRawSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildZip, crc32 } from '../../src/lib/doc-export/zip';
import { inspectAndOpenZip } from '../../src/lib/doc-import/zip-guard';
import { buildRpageV2, parseRpageV2 } from '../../src/lib/rpage-v2';
import { parseZones } from '../../src/lib/zones';

// 0194 (LOW-1282-3): 글 항목 압축. 저장한 파일을 우리 읽기가 반드시 다시 열 수 있어야 한다.
const MIXED = Array.from({ length: 1500 }, (_, i) => `## 항목 ${i}\n\n${i * 7919} 번째 글입니다. 값은 ${(i * 104729) % 9973} 입니다.\n`).join('\n');
const methods = (b: Uint8Array) => Object.fromEntries(inspectAndOpenZip(b).listEntries().map((e) => [e.name, e.compressionMethod]));
const total = (b: Uint8Array) => inspectAndOpenZip(b).listEntries().reduce((n, e) => n + e.uncompressedSize, 0);

describe('0194 · .rpage v2 압축', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('mimetype은 첫 항목·무압축, 글 항목은 압축되고 왕복이 같다', async () => {
    const b = await buildRpageV2({ preset: 'report', markdown: MIXED });
    const m = methods(b);
    expect(Object.keys(m)[0]).toBe('mimetype');
    expect(m.mimetype).toBe(0);
    for (const n of ['content.md', 'document.ir.json', 'preview.html']) expect(m[n]).toBe(8);
    expect(b.length).toBeLessThan(total(b) / 3);
    const back = await parseRpageV2(b);
    expect(back.markdown).toBe(MIXED);
    expect(back.integrity).toBe('ok');
  });

  it('같은 글자가 반복돼 압축비가 높은 글도 저장한 뒤 다시 열린다', async () => {
    for (const md of ['가'.repeat(600_000), 'a\n'.repeat(4_000), ' '.repeat(1_000_000), '- 같은 줄\n'.repeat(5_000)]) {
      const back = await parseRpageV2(await buildRpageV2({ preset: '2col', markdown: md }));
      expect(back.markdown === md).toBe(true);
      expect(back.integrity).toBe('ok');
    }
  });

  it('CompressionStream이 없거나 deflate-raw를 모르면 무압축으로 저장한다', async () => {
    vi.stubGlobal('CompressionStream', undefined);
    const a = await buildRpageV2({ preset: 'report', markdown: MIXED });
    vi.stubGlobal('CompressionStream', class { constructor() { throw new TypeError('deflate-raw'); } });
    const b = await buildRpageV2({ preset: 'report', markdown: MIXED });
    for (const z of [a, b]) {
      expect(Object.values(methods(z)).every((m) => m === 0)).toBe(true);
      expect((await parseRpageV2(z)).markdown).toBe(MIXED);
    }
  });

  it('짧은 문단이 아주 많아 IR·미리보기가 상한을 넘는 글도 다시 열리고 구역이 남는다', async () => {
    const short = 'a1\n\n'.repeat(490_000);
    const cells = '|&'.repeat(200) + '|\n';
    const table = cells + '|:-:'.repeat(200) + '|\n' + cells.repeat(4_900);
    for (const md of [short, table]) {
      const zones = parseZones({ version: 1, zones: [{ id: 'z', kind: 'callout', range: { start: 0, end: 2 }, locked: true }] }, md.length);
      const bytes = await buildRpageV2({ preset: 'report', markdown: md, zones });
      const back = await parseRpageV2(bytes);
      expect(back.markdown === md).toBe(true);
      expect(back.integrity).toBe('ok');
      expect(back.zones).toEqual(zones);
      expect(JSON.parse(await inspectAndOpenZip(bytes).extractTextPart('manifest.json', 1e6)).irBlocks).toBe('omitted');
      expect(await inspectAndOpenZip(bytes).extractTextPart('preview.html', 16 * 1024 * 1024)).toContain('</body>');
    }
  });

  it('mimetype은 확정 철자로 쓰고, 옛 철자로 저장된 파일도 연다', async () => {
    const b = await buildRpageV2({ preset: 'report', markdown: MIXED });
    const mime = 'application/vnd.repaginate.rpage+zip';
    expect(await inspectAndOpenZip(b).extractTextPart('mimetype', 128)).toBe(mime);
    const old = buildZip([['mimetype', 'application/vnd.repagine.rpage+zip'], ...(await Promise.all(['manifest.json', 'document.ir.json', 'content.md', 'styles.json', 'preview.html'].map(async (n) => [n, await inspectAndOpenZip(b).extractTextPart(n, 16 * 1024 * 1024)] as const)))]);
    expect((await parseRpageV2(old)).markdown).toBe(MIXED);
  });

  it('PDF는 이미 압축된 형식이라 그대로 담는다', async () => {
    const b = await buildRpageV2({ preset: 'report', markdown: MIXED, pdf: new Uint8Array(5_000) });
    expect(methods(b)['preview.pdf']).toBe(0);
  });

  it('작성기: CRC·원래 크기는 원문 기준, 압축본을 안 주면 예전과 같은 바이트', () => {
    const data = new TextEncoder().encode('aaaaaaaaaa');
    const packed = new Uint8Array([0x4b, 0x84, 0x03, 0x00]); // deflate('a' x 10)
    expect(new TextDecoder().decode(inflateRawSync(packed))).toBe('aaaaaaaaaa');
    const z = buildZip([['x', data, packed]]);
    const v = new DataView(z.buffer);
    expect([v.getUint16(8, true), v.getUint32(14, true), v.getUint32(18, true), v.getUint32(22, true)]).toEqual([8, crc32(data), 4, 10]);
    expect(buildZip([['x', data]])).toEqual(buildZip([['x', data, undefined]]));
  });
});
