// 0145 (1055 §4-1 ② · 1060 §5-1): 파서 보강 회귀 테스트.
// Blob 크기 선검사 · 합치기 f.size 선검사 · XML DOCTYPE/ENTITY 변형 · 프로토타입 오염 속성 거부 · 엔트리 수/비율 상한.
import { deflateRawSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { parseLocalOfficeDocument } from '../../src/lib/doc-import';
import { parseGuardedXml } from '../../src/lib/doc-import/xml-guard';
import { inspectAndOpenZip } from '../../src/lib/doc-import/zip-guard';
import { readMergeInputs, MERGE_MESSAGES } from '../../src/ui/merge-panel';

const enc = new TextEncoder();

function zip(files: { name: string; content: string; method?: 0 | 8 }[]): Uint8Array {
  const locals: Uint8Array[] = [];
  const cds: Uint8Array[] = [];
  let off = 0;
  for (const f of files) {
    const nb = enc.encode(f.name);
    const raw = enc.encode(f.content);
    const method = f.method ?? 0;
    const pay = method === 8 ? new Uint8Array(deflateRawSync(raw)) : raw;
    const l = new Uint8Array(30 + nb.length);
    const lv = new DataView(l.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, method, true);
    lv.setUint32(18, pay.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, nb.length, true);
    l.set(nb, 30);
    locals.push(l, pay);
    const c = new Uint8Array(46 + nb.length);
    const cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true);
    cv.setUint32(20, pay.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, nb.length, true);
    cv.setUint32(42, off, true);
    c.set(nb, 46);
    cds.push(c);
    off += l.length + pay.length;
  }
  const cdSize = cds.reduce((a, c) => a + c.length, 0);
  const e = new Uint8Array(22);
  const ev = new DataView(e.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, off, true);
  const out = new Uint8Array(off + cdSize + 22);
  let p = 0;
  for (const c of [...locals, ...cds, e]) {
    out.set(c, p);
    p += c.length;
  }
  return out;
}

/** arrayBuffer()를 부르면 기록하는 가짜 Blob(크기만 크게 선언). */
class SpyBlob extends Blob {
  reads = 0;
  constructor(private readonly fakeSize: number) {
    super([new Uint8Array(4)]);
  }
  override get size(): number {
    return this.fakeSize;
  }
  override arrayBuffer(): Promise<ArrayBuffer> {
    this.reads++;
    return super.arrayBuffer();
  }
}

describe('0145 파서 보강', () => {
  it('① Blob 입력은 arrayBuffer() 전에 size로 거른다(상한 초과·0바이트는 읽지 않음)', async () => {
    const big = new SpyBlob(30 * 1024 * 1024 + 1);
    const r1 = await parseLocalOfficeDocument(big, 'big.hwpx');
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.errorCode).toBe('INPUT_TOO_LARGE');
    expect(big.reads).toBe(0);

    const empty = new SpyBlob(0);
    const r2 = await parseLocalOfficeDocument(empty, 'empty.pptx');
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.errorCode).toBe('SYNTAX_PARSE_ERROR');
    expect(empty.reads).toBe(0);

    const src = readFileSync('src/lib/doc-import/index.ts', 'utf8');
    expect((src.match(/toUint8Array\(input, limits\.maxArchiveBytes\)/g) ?? []).length).toBe(2);
  });

  it('② 합치기: 합계 상한보다 큰 .md는 text()를 부르지 않고 건너뛴다', async () => {
    let reads = 0;
    const mk = (name: string, size: number) => ({
      name,
      size,
      text: async () => {
        reads++;
        return '# ' + name;
      },
    });
    const r = await readMergeInputs([mk('01.md', 100), mk('big.md', 65_537), mk('x.png', 10_000_000)]);
    expect(r.tooBig).toBe(1);
    expect(r.inputs.map((i) => i.name)).toEqual(['01.md', 'x.png']);
    expect(reads).toBe(1);
    expect(MERGE_MESSAGES.TOO_BIG(1)).toContain('65,536');
    const src = readFileSync('src/ui/merge-panel.ts', 'utf8');
    expect(src).toContain('void readMergeInputs(files)');
    expect(src).not.toMatch(/files\.map\(async \(f\) => \(\{ name: f\.name, text/);
  });

  it('③ DOCTYPE/ENTITY 변형(대소문자·공백·개행·선행 주석·내부 서브셋)을 모두 거부', () => {
    const variants = [
      '<!doctype a><a/>',
      '<!DocType a><a/>',
      '<!  DOCTYPE a><a/>',
      '<!\nDOCTYPE a><a/>',
      '<!--x--><!DOCTYPE a [<!ENTITY e "x">]><a>&e;</a>',
      '<a><!ENTITY e SYSTEM "file:///etc/passwd"></a>',
      '<?xml version="1.0"?>\r\n<!DOCTYPE a PUBLIC "-//x" "http://x/y.dtd"><a/>',
      '\uFEFF<!DOCTYPE a><a/>',
      '<!ELEMENT a ANY><a/>',
      '<!ATTLIST a b CDATA "c"><a/>',
      '<a>&xxe;</a>',
      '<a>&#x110000;</a>',
    ];
    for (const v of variants) {
      expect(() => parseGuardedXml(v), v).toThrow();
    }
    expect(parseGuardedXml('<a b="&amp;&#65;">t</a>').attrs['b']).toBe('&A');
  });

  it('④ 속성 맵은 프로토타입 없음 + __proto__/constructor/prototype 속성 거부', () => {
    const el = parseGuardedXml('<a Id="r1" toString="x"/>');
    expect(Object.getPrototypeOf(el.attrs)).toBe(null);
    expect(el.attrs['toString']).toBe('x');
    expect(el.attrs['hasOwnProperty']).toBeUndefined();
    for (const bad of ['__proto__', 'constructor', 'prototype']) {
      expect(() => parseGuardedXml(`<a ${bad}="1"/>`), bad).toThrow();
    }
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
    expect(() => parseGuardedXml('<a x="1" x="2"/>')).toThrow();
  });

  it('⑤ 엔트리 수 상한·압축비 상한·경계값', () => {
    const three = zip([
      { name: 'a.xml', content: '<a/>' },
      { name: 'b.xml', content: '<b/>' },
      { name: 'c.xml', content: '<c/>' },
    ]);
    expect(() => inspectAndOpenZip(three, { maxEntryCount: 2 })).toThrow();
    expect(() => inspectAndOpenZip(three, { maxEntryCount: 3 })).not.toThrow();

    const bomb = zip([{ name: 'a.xml', content: '<a>' + 'x'.repeat(200_000) + '</a>', method: 8 }]);
    expect(() => inspectAndOpenZip(bomb)).toThrow();
    expect(() => inspectAndOpenZip(bomb, { maxCompressionRatio: 100_000 })).not.toThrow();
  });
});
