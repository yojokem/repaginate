import { describe, it, expect } from 'vitest';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { markdownToTypst } from '../../src/core/transpile';
import {
  parseHwp5Header,
  readRecords,
  decodeParaText,
  escapeLine,
  extractHwp5Text,
  type Inflate,
} from '../../src/lib/doc-import/hwp5-bodytext';
import type { CfbFile } from '../../src/lib/doc-import/cfb-guard';
import { DocImportSecurityError } from '../../src/lib/doc-import/types';

function header(props: number, major = 5): Uint8Array {
  const b = new Uint8Array(256);
  const sig = 'HWP Document File';
  for (let i = 0; i < sig.length; i++) b[i] = sig.charCodeAt(i);
  const v = new DataView(b.buffer);
  v.setUint32(32, (major << 24) | (1 << 16), true);
  v.setUint32(36, props, true);
  return b;
}

function rec(tag: number, level: number, payload: Uint8Array): Uint8Array {
  const big = payload.byteLength >= 0xfff;
  const out = new Uint8Array(4 + (big ? 4 : 0) + payload.byteLength);
  const v = new DataView(out.buffer);
  v.setUint32(0, (tag & 0x3ff) | ((level & 0x3ff) << 10) | ((big ? 0xfff : payload.byteLength) << 20), true);
  if (big) v.setUint32(4, payload.byteLength, true);
  out.set(payload, big ? 8 : 4);
  return out;
}

function utf16(units: number[]): Uint8Array {
  const b = new Uint8Array(units.length * 2);
  const v = new DataView(b.buffer);
  units.forEach((u, i) => v.setUint16(i * 2, u, true));
  return b;
}
const chars = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const para = (s: string) => rec(67, 1, utf16([...chars(s), 13]));
const concat = (...xs: Uint8Array[]) => {
  const o = new Uint8Array(xs.reduce((a, x) => a + x.byteLength, 0));
  let p = 0;
  for (const x of xs) (o.set(x, p), (p += x.byteLength));
  return o;
};

function fakeCfb(streams: Record<string, Uint8Array>): CfbFile {
  return {
    sectorSize: 512,
    entries: [],
    readStream: (p) => streams[p] ?? null,
  };
}
const nodeInflate: Inflate = async (b, max) => {
  const out = new Uint8Array(inflateRawSync(b));
  if (out.byteLength > max) throw new Error('INPUT_TOO_LARGE');
  return out;
};

function expectReject(fn: () => unknown) {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(DocImportSecurityError);
    return;
  }
  throw new Error('expected rejection');
}

describe('hwp5-bodytext (314 #6 후속)', () => {
  it('header: accepts v5, rejects bad sig / v3 / encrypted / distribution', () => {
    expect(parseHwp5Header(header(1))).toEqual({ version: '5.1.0.0', compressed: true });
    const bad = header(0);
    bad[0] = 0x41;
    expectReject(() => parseHwp5Header(bad));
    expectReject(() => parseHwp5Header(header(0, 3)));
    expectReject(() => parseHwp5Header(header(2)));
    expectReject(() => parseHwp5Header(header(4)));
    expectReject(() => parseHwp5Header(null));
  });

  it('records: normal + extended size, rejects truncation', () => {
    const big = new Uint8Array(5000).fill(0x41);
    const sec = concat(rec(66, 0, new Uint8Array(22)), rec(67, 1, big));
    const rs = readRecords(sec);
    expect(rs.map((r) => [r.tag, r.level, r.payload.byteLength])).toEqual([[66, 0, 22], [67, 1, 5000]]);
    expectReject(() => readRecords(sec.subarray(0, sec.byteLength - 1)));
    expectReject(() => readRecords(new Uint8Array([1, 2])));
  });

  it('para text: skips inline/extended controls (8 units), maps tab/line break', () => {
    const ctrl = (c: number) => [c, 0x6c62, 0x7473, 0, 0, 0, 0, c];
    const t = decodeParaText(utf16([...chars('가나'), ...ctrl(11), ...chars('다'), ...ctrl(9), ...chars('라'), 10, ...chars('마'), 13, ...chars('X')]));
    expect(t).toBe('가나다\t라\n마');
  });

  it('para text: strips lone surrogates and bidi overrides', () => {
    expect(decodeParaText(utf16([0xd800, 0x41, 0x202e, 0x42, 13]))).toBe('AB');
  });

  it('escapeLine: markdown/pagebreak markers in body stay literal', () => {
    expect(escapeLine('# 제목')).toBe('\\# 제목');
    expect(escapeLine('<!-- pagebreak -->')).toBe('\\<!-- pagebreak -->');
    expect(escapeLine('\\newpage')).toBe('\\\\newpage');
    expect(escapeLine('1. 항목')).toBe('1\\. 항목');
    expect(escapeLine('= 등호')).toBe('\\= 등호');
    expect(escapeLine('---')).toBe('\\---');
    expect(escapeLine('본문 # 그대로')).toBe('본문 # 그대로');
  });

  it('MED-348-1: escaped lines render as the original text after transpile', () => {
    for (const src of ['# 둘째', '<!-- pagebreak -->', '\\newpage', '1. 항목', '---', '> 인용', '- 항목', '= 등호', '+ 더하기']) {
      const typ = markdownToTypst(escapeLine(src));
      expect(typ).not.toContain('#pagebreak');
      expect(typ).not.toMatch(/^(=|-|\+|\d+\.)\s/);
    }
    expect(markdownToTypst(escapeLine('# 둘째'))).toBe('\\# 둘째');
    expect(markdownToTypst(escapeLine('1. 항목'))).toBe('1\\. 항목');
  });

  it('MED-348-2: injected inflate errors are normalized to S-2', async () => {
    const bad = async () => {
      throw new RangeError('too big');
    };
    await expect(
      extractHwp5Text(fakeCfb({ FileHeader: header(1), 'BodyText/Section0': new Uint8Array([1, 2, 3]) }), bad),
    ).rejects.toBeInstanceOf(DocImportSecurityError);
  });

  it('extract: compressed multi-section → markdown', async () => {
    const s0 = deflateRawSync(concat(para('첫 문단'), para('# 둘째')));
    const s1 = deflateRawSync(para('셋째'));
    const r = await extractHwp5Text(
      fakeCfb({ FileHeader: header(1), 'BodyText/Section0': new Uint8Array(s0), 'BodyText/Section1': new Uint8Array(s1) }),
      nodeInflate,
    );
    expect(r.sectionCount).toBe(2);
    expect(r.markdown).toBe('첫 문단\n\n\\# 둘째\n\n셋째');
  });

  it('extract: uncompressed ok; no section / total limit rejected', async () => {
    const r = await extractHwp5Text(fakeCfb({ FileHeader: header(0), 'BodyText/Section0': para('평문') }), nodeInflate);
    expect(r.markdown).toBe('평문');
    await expect(extractHwp5Text(fakeCfb({ FileHeader: header(0) }), nodeInflate)).rejects.toBeInstanceOf(DocImportSecurityError);
    await expect(
      extractHwp5Text(fakeCfb({ FileHeader: header(0), 'BodyText/Section0': para('가'.repeat(100)) }), nodeInflate, {
        maxEntryUncompressedBytes: 50,
      }),
    ).rejects.toBeInstanceOf(DocImportSecurityError);
  });
});
