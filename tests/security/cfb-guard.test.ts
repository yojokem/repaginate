import { describe, it, expect } from 'vitest';
import { readCfb, isCfb } from '../../src/lib/doc-import/cfb-guard';
import { DocImportSecurityError } from '../../src/lib/doc-import/types';

/**
 * 298 #6 cfb-guard 테스트용 최소 CFB v3(512 B 섹터) 작성기.
 * 레이아웃: [헤더][FAT 1][디렉터리 1][미니FAT 1][미니스트림 n][큰 스트림 m]
 */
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

const pattern = (n: number, seed: number) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + seed) & 0xff);

function expectReject(fn: () => unknown, code = 'SYNTAX_PARSE_ERROR') {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(DocImportSecurityError);
    expect((e as DocImportSecurityError).errorCode).toBe(code);
    return;
  }
  throw new Error('expected rejection');
}

describe('cfb-guard (298 #6)', () => {
  const small = pattern(100, 1);
  const big = pattern(5000, 3);

  it('lists entries and reads mini + regular streams byte-exact', () => {
    const { buf } = build({ small, big });
    expect(isCfb(buf)).toBe(true);
    const cfb = readCfb(buf);
    expect(cfb.sectorSize).toBe(512);
    expect(cfb.entries.map((e) => e.path).sort()).toEqual(['BodyText', 'BodyText/Section0', 'FileHeader']);
    expect(cfb.readStream('FileHeader')).toEqual(small);
    expect(cfb.readStream('BodyText/Section0')).toEqual(big);
    expect(cfb.readStream('BodyText')).toBeNull();
    expect(cfb.readStream('Nope')).toBeNull();
  });

  it('rejects non-CFB and bad magic', () => {
    expectReject(() => readCfb(new Uint8Array(1024)));
    const { buf } = build({ small, big });
    buf[0] = 0;
    expect(isCfb(buf)).toBe(false);
    expectReject(() => readCfb(buf));
  });

  it('rejects sector sizes other than 512/4096', () => {
    const { buf, v } = build({ small, big });
    v.setUint16(0x1e, 10, true);
    expectReject(() => readCfb(buf));
  });

  it('rejects a FAT chain loop', () => {
    const { buf, v, sec, bigStart } = build({ small, big });
    v.setUint32(sec(0) + (bigStart + 2) * 4, bigStart, true);
    const cfb = readCfb(buf);
    expectReject(() => cfb.readStream('BodyText/Section0'));
  });

  it('rejects a chain shorter than the declared stream size', () => {
    const { buf, v, sec } = build({ small, big });
    v.setUint32(sec(1) + 2 * 128 + 0x78, 9000, true);
    const cfb = readCfb(buf);
    expectReject(() => cfb.readStream('BodyText/Section0'));
  });

  it('rejects a directory cycle', () => {
    const { buf, v, sec } = build({ small, big });
    v.setUint32(sec(1) + 2 * 128 + 0x48, 1, true); // Section0.right -> BodyText
    expectReject(() => readCfb(buf));
  });

  it('rejects a sector id past end of file', () => {
    const { buf, v } = build({ small, big });
    v.setUint32(0x30, 999, true);
    expectReject(() => readCfb(buf));
  });

  it('enforces maxCfbStreams and maxCfbStreamBytes', () => {
    const { buf } = build({ small, big });
    expectReject(() => readCfb(buf, { maxCfbStreams: 2 }), 'INPUT_TOO_LARGE');
    expectReject(() => readCfb(buf, { maxCfbStreamBytes: 4096 }), 'INPUT_TOO_LARGE');
    expectReject(() => readCfb(buf, { maxArchiveBytes: 1024 }), 'INPUT_TOO_LARGE');
  });
});

/**
 * 334 MED-334-3·4, LOW-334-5용 평면 작성기: 루트 아래 형제 스트림만, 미니 스트림 없음.
 * 레이아웃: [헤더][FAT 1][디렉터리 d][데이터 k]. 각 엔트리는 데이터 체인 내 시작·크기 지정.
 */
function buildFlat(items: Array<{ name: string; start: number; size: number }>, dataSectors: number) {
  const S = 512;
  const dirSectors = Math.ceil((items.length + 1) / 4);
  const total = 1 + dirSectors + dataSectors;
  const buf = new Uint8Array(S * (1 + total));
  const v = new DataView(buf.buffer);
  [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].forEach((b, i) => (buf[i] = b));
  v.setUint16(0x1a, 3, true);
  v.setUint16(0x1c, 0xfffe, true);
  v.setUint16(0x1e, 9, true);
  v.setUint16(0x20, 6, true);
  v.setUint32(0x2c, 1, true);
  v.setUint32(0x30, 1, true);
  v.setUint32(0x38, 4096, true);
  v.setUint32(0x3c, END, true);
  v.setUint32(0x40, 0, true);
  v.setUint32(0x44, END, true);
  for (let i = 0; i < 109; i++) v.setUint32(0x4c + i * 4, FREE, true);
  v.setUint32(0x4c, 0, true);
  const sec = (sid: number) => (sid + 1) * S;
  const fat = new Array(128).fill(FREE);
  fat[0] = 0xfffffffd;
  for (let i = 0; i < dirSectors; i++) fat[1 + i] = i === dirSectors - 1 ? END : 2 + i;
  const dataStart = 1 + dirSectors;
  for (let i = 0; i < dataSectors; i++) fat[dataStart + i] = i === dataSectors - 1 ? END : dataStart + i + 1;
  fat.forEach((x, i) => v.setUint32(sec(0) + i * 4, x, true));
  const dir = (n: number, name: string, type: number, right: number, child: number, start: number, size: number) => {
    const o = sec(1 + Math.floor(n / 4)) + (n % 4) * 128;
    for (let i = 0; i < name.length; i++) v.setUint16(o + i * 2, name.charCodeAt(i), true);
    v.setUint16(o + 0x40, (name.length + 1) * 2, true);
    buf[o + 0x42] = type;
    v.setUint32(o + 0x44, NOS, true);
    v.setUint32(o + 0x48, right, true);
    v.setUint32(o + 0x4c, child, true);
    v.setUint32(o + 0x74, start, true);
    v.setUint32(o + 0x78, size, true);
  };
  dir(0, 'Root Entry', 5, NOS, items.length ? 1 : NOS, END, 0);
  // 비균형: 형제를 오른쪽으로 한 줄로 잇는다
  items.forEach((it, i) => dir(1 + i, it.name, 2, i + 1 < items.length ? 2 + i : NOS, NOS, it.size ? dataStart + it.start : END, it.size));
  for (let i = 0; i < dataSectors * S; i++) buf[sec(dataStart) + i] = (i * 13) & 0xff;
  return buf;
}

describe('cfb-guard 0006 (334 MED-334-3·4, LOW-334-5)', () => {
  it('accepts an unbalanced sibling chain past 64 (MED-334-3)', () => {
    const items = Array.from({ length: 100 }, (_, i) => ({ name: `S${i}`, start: 0, size: 0 }));
    const cfb = readCfb(buildFlat(items, 1));
    expect(cfb.entries.length).toBe(100);
    expect(cfb.readStream('S99')).toEqual(new Uint8Array(0));
  });

  it('rejects two streams sharing a sector chain (MED-334-4)', () => {
    const buf = buildFlat([
      { name: 'A', start: 0, size: 5000 },
      { name: 'B', start: 0, size: 5000 },
    ], 10);
    const cfb = readCfb(buf);
    expect(cfb.readStream('A')?.byteLength).toBe(5000);
    expect(cfb.readStream('A')?.byteLength).toBe(5000); // 같은 스트림 재읽기는 허용
    expectReject(() => cfb.readStream('B'));
  });

  it('rejects a stream that points into the directory chain (MED-334-4)', () => {
    const buf = buildFlat([{ name: 'A', start: 0, size: 400 }], 1);
    const v = new DataView(buf.buffer);
    v.setUint32((1 + 1) * 512 + 128 + 0x74, 1, true); // A.start -> 디렉터리 섹터(sid 1), 1섹터 체인
    const cfb = readCfb(buf); // 디렉터리 자체는 정상
    expectReject(() => cfb.readStream('A'));
  });

  it("rejects '/' in a name and duplicate paths (LOW-334-5)", () => {
    expectReject(() => readCfb(buildFlat([{ name: 'A/B', start: 0, size: 0 }], 1)));
    expectReject(() => readCfb(buildFlat([{ name: 'A', start: 0, size: 0 }, { name: 'A', start: 0, size: 0 }], 1)));
  });
});
