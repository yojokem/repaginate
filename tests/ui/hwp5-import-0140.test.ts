import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { createHwp5Adapter, inflateRawCapped } from '../../src/lib/doc-import/hwp5-adapter';
import { parseLocalOfficeDocument } from '../../src/lib/doc-import';
import { isOfficeImportName } from '../../src/ui/office-import';

// 0140: .hwp(5.0) 본문 어댑터 연결. CFB v3 작성기는 tests/security/cfb-guard.test.ts와 같은 최소 레이아웃.
const END = 0xfffffffe;
const FREE = 0xffffffff;
const NOS = 0xffffffff;

interface Spec { small: Uint8Array; big: Uint8Array }

function build({ small, big }: Spec) {
  const S = 512;
  const miniSectors = Math.max(1, Math.ceil(small.byteLength / 64));
  const miniDataSectors = Math.ceil((miniSectors * 64) / S);
  const bigSectors = Math.ceil(big.byteLength / S);
  const total = 3 + miniDataSectors + bigSectors;
  const buf = new Uint8Array(S * (1 + total));
  const v = new DataView(buf.buffer);
  [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].forEach((b, i) => (buf[i] = b));
  v.setUint16(0x18, 0x3e, true);
  v.setUint16(0x1a, 3, true);
  v.setUint16(0x1c, 0xfffe, true);
  v.setUint16(0x1e, 9, true);
  v.setUint16(0x20, 6, true);
  v.setUint32(0x2c, 1, true); // FAT sectors
  v.setUint32(0x30, 1, true); // first dir sector
  v.setUint32(0x38, 4096, true);
  v.setUint32(0x3c, 2, true); // first mini FAT
  v.setUint32(0x40, 1, true);
  v.setUint32(0x44, END, true);
  v.setUint32(0x48, 0, true);
  for (let i = 0; i < 109; i++) v.setUint32(0x4c + i * 4, FREE, true);
  v.setUint32(0x4c, 0, true);
  const sec = (sid: number) => (sid + 1) * S;
  // FAT
  const fat = new Array(128).fill(FREE);
  fat[0] = 0xfffffffd;
  fat[1] = END;
  fat[2] = END;
  for (let i = 0; i < miniDataSectors; i++) fat[3 + i] = i === miniDataSectors - 1 ? END : 4 + i;
  const bigStart = 3 + miniDataSectors;
  for (let i = 0; i < bigSectors; i++) fat[bigStart + i] = i === bigSectors - 1 ? END : bigStart + i + 1;
  fat.forEach((x, i) => v.setUint32(sec(0) + i * 4, x, true));
  // mini FAT
  for (let i = 0; i < 128; i++) v.setUint32(sec(2) + i * 4, FREE, true);
  for (let i = 0; i < miniSectors; i++) v.setUint32(sec(2) + i * 4, i === miniSectors - 1 ? END : i + 1, true);
  buf.set(small, sec(3));
  buf.set(big, sec(bigStart));
  // dir: 0 root, 1 storage "BodyText", 2 stream "Section0"(big, child of 1), 3 stream "FileHeader"(small)
  const dir = (n: number, name: string, type: number, left: number, right: number, child: number, start: number, size: number) => {
    const o = sec(1) + n * 128;
    for (let i = 0; i < name.length; i++) v.setUint16(o + i * 2, name.charCodeAt(i), true);
    v.setUint16(o + 0x40, (name.length + 1) * 2, true);
    buf[o + 0x42] = type;
    v.setUint32(o + 0x44, left, true);
    v.setUint32(o + 0x48, right, true);
    v.setUint32(o + 0x4c, child, true);
    v.setUint32(o + 0x74, start, true);
    v.setUint32(o + 0x78, size, true);
  };
  dir(0, 'Root Entry', 5, NOS, NOS, 1, 3, miniSectors * 64);
  dir(1, 'BodyText', 1, NOS, 3, 2, 0, 0);
  dir(2, 'Section0', 2, NOS, NOS, NOS, bigStart, big.byteLength);
  dir(3, 'FileHeader', 2, NOS, NOS, NOS, 0, small.byteLength);
  return { buf, v, sec, bigStart };
}


function fileHeader(props: number): Uint8Array {
  const b = new Uint8Array(256);
  const sig = 'HWP Document File';
  for (let i = 0; i < sig.length; i++) b[i] = sig.charCodeAt(i);
  const v = new DataView(b.buffer);
  v.setUint32(32, (5 << 24) | (1 << 16), true);
  v.setUint32(36, props, true);
  return b;
}

function rec(tag: number, payload: Uint8Array): Uint8Array {
  const big = payload.byteLength >= 0xfff;
  const out = new Uint8Array(4 + (big ? 4 : 0) + payload.byteLength);
  const v = new DataView(out.buffer);
  v.setUint32(0, (tag & 0x3ff) | ((big ? 0xfff : payload.byteLength) << 20), true);
  if (big) v.setUint32(4, payload.byteLength, true);
  out.set(payload, big ? 8 : 4);
  return out;
}

function utf16(s: string): Uint8Array {
  const b = new Uint8Array(s.length * 2);
  const v = new DataView(b.buffer);
  for (let i = 0; i < s.length; i++) v.setUint16(i * 2, s.charCodeAt(i), true);
  return b;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.byteLength, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.byteLength; }
  return out;
}

const PARA_TEXT = 0x10 + 51;

function hwp(paras: string[]): Uint8Array {
  // 본문 섹션은 4096 B 이상이어야 큰 스트림 경로를 탄다: 본문 외 레코드(tag 0x10)로 채운다.
  const section = concat([...paras.map((p) => rec(PARA_TEXT, utf16(p))), rec(0x10, new Uint8Array(4200))]);
  return build({ small: fileHeader(0), big: section }).buf;
}

describe('0140 .hwp 5.0 import', () => {
  it('extracts paragraphs from an uncompressed .hwp through the adapter', async () => {
    const res = await parseLocalOfficeDocument(hwp(['첫 문단', '둘째 #문단']), '보고서.hwp', { hwpxAdapter: createHwp5Adapter() });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.format).toBe('hwp');
    expect(res.markdown).toContain('첫 문단');
    expect(res.markdown).toContain('둘째');
  });

  it('without the adapter .hwp stays UNSUPPORTED_BROWSER (old behavior kept)', async () => {
    const res = await parseLocalOfficeDocument(hwp(['x']), 'a.hwp');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.errorCode).toBe('UNSUPPORTED_BROWSER');
  });

  it('inflateRawCapped inflates and stops past the cap', async () => {
    const raw = new Uint8Array(5000).fill(65);
    const z = new Uint8Array(deflateRawSync(raw));
    expect((await inflateRawCapped(z, 10000)).byteLength).toBe(5000);
    await expect(inflateRawCapped(z, 1000)).rejects.toMatchObject({ errorCode: 'INPUT_TOO_LARGE' });
  });

  it('open-file accepts .hwp and the worker builds the adapter itself', () => {
    expect(isOfficeImportName('문서.HWP')).toBe(true);
    const app = readFileSync(new URL('../../src/ui/app.ts', import.meta.url), 'utf8');
    expect(app).toContain("fileInput.accept = '.rpage,.md,.txt,.html,.htm,.hwpx,.pptx,.hwp,.docx,.pdf'; // 0139·0140·0154·0172 · 기둥2 PDF");
    expect(app).toContain('hwpxAdapter: createHwp5Adapter()');
    const w = readFileSync(new URL('../../src/lib/doc-import/doc-import.worker.ts', import.meta.url), 'utf8');
    expect(w).toContain('hwpxAdapter: createHwp5Adapter(limits)');
    const mod = readFileSync(new URL('../../src/lib/doc-import/hwp5-adapter.ts', import.meta.url), 'utf8');
    expect(mod).not.toMatch(/innerHTML|fetch\(|indexedDB|localStorage|XMLHttpRequest/);
  });
});
