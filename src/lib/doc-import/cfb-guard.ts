import { DocImportSecurityError, resolveLimits, type DocImportLimits } from './types';

/**
 * 298-클로드 #6: 구형 HWP(v5)·PPT 공통 OLE2/CFB 리더 (자체 구현, 새 의존성 0).
 * - 섹터 크기 512(v3)/4096(v4)만 허용, 그 외 S-10 거부.
 * - FAT/미니FAT/DIFAT/디렉터리 체인은 방문 섹터 중복·길이 초과 시 즉시 거부(루프 방지).
 * - 디렉터리 엔트리 수 maxCfbStreams, 스트림당 maxCfbStreamBytes 상한.
 * - (334 변경) 섹터 소유권: 한 섹터(미니 섹터 포함)는 한 체인만 소유. 공유 시 S-10 (증폭 방지, MED-334-4).
 * - (334 변경) 깊이 64는 저장소 중첩(child)만 센다. 형제(left/right)는 visited + maxCfbStreams로 제한 (MED-334-3).
 * 이 모듈은 바이트를 읽기만 하며 네트워크·DOM 접근 0. HWP/PPT는 골든+클로드B PASS 전 미출시(U-1).
 */

const MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const FREESECT = 0xffffffff;
const ENDOFCHAIN = 0xfffffffe;
const FATSECT = 0xfffffffd;
const DIFSECT = 0xfffffffc;
const NOSTREAM = 0xffffffff;
const MAX_REGSECT = 0xfffffffa;
const DIR_ENTRY_BYTES = 128;
const HEADER_DIFAT_COUNT = 109;

export interface CfbEntry {
  /** '/' 구분 경로 (루트 제외), 예: 'BodyText/Section0' */
  path: string;
  name: string;
  type: 'storage' | 'stream';
  size: number;
}

export interface CfbFile {
  sectorSize: 512 | 4096;
  entries: readonly CfbEntry[];
  /** 경로가 정확히 일치하는 스트림 바이트. 없으면 null. */
  readStream(path: string): Uint8Array | null;
}

function fail(gate: 'S-2' | 'S-10' = 'S-10'): never {
  throw new DocImportSecurityError(gate === 'S-2' ? 'INPUT_TOO_LARGE' : 'SYNTAX_PARSE_ERROR', gate);
}

export function isCfb(bytes: Uint8Array): boolean {
  if (bytes.byteLength < MAGIC.length) return false;
  for (let i = 0; i < MAGIC.length; i++) if (bytes[i] !== MAGIC[i]) return false;
  return true;
}

interface SectorIo {
  sectorSize: number;
  sectorCount: number;
  view: DataView;
  bytes: Uint8Array;
}

function sectorOffset(io: SectorIo, sid: number): number {
  if (sid > MAX_REGSECT || sid >= io.sectorCount) fail();
  return (sid + 1) * io.sectorSize;
}

/** FAT 체인을 따라간다. 중복 방문·최대 길이 초과·잘못된 sid는 즉시 거부. */
function walkChain(start: number, table: Uint32Array, maxLen: number): number[] {
  const out: number[] = [];
  if (start === ENDOFCHAIN) return out;
  const seen = new Set<number>();
  let sid = start;
  while (sid !== ENDOFCHAIN) {
    if (sid > MAX_REGSECT || sid >= table.length || seen.has(sid)) fail();
    if (out.length >= maxLen) fail();
    seen.add(sid);
    out.push(sid);
    sid = table[sid];
  }
  return out;
}

function decodeName(bytes: Uint8Array, off: number, nameLen: number): string {
  if (nameLen < 2 || nameLen > 64 || nameLen % 2 !== 0) fail();
  const units: number[] = [];
  for (let i = 0; i < nameLen - 2; i += 2) units.push(bytes[off + i] | (bytes[off + i + 1] << 8));
  const name = String.fromCharCode(...units);
  // LOW-334-5: '/'는 경로 구분자라 이름에 허용하지 않는다.
  if (name.includes('/')) fail();
  return name;
}

/** MED-334-4: 섹터 소유권 장부. 같은 섹터를 다른 체인이 다시 쓰면 거부. */
class SectorOwners {
  private owner = new Map<number, string>();
  claim(sids: readonly number[], who: string): void {
    for (const sid of sids) {
      const prev = this.owner.get(sid);
      if (prev !== undefined && prev !== who) fail();
    }
    for (const sid of sids) this.owner.set(sid, who);
  }
}

export function readCfb(input: Uint8Array, limitOverrides?: Partial<DocImportLimits>): CfbFile {
  const limits = resolveLimits(limitOverrides);
  if (input.byteLength > limits.maxArchiveBytes) fail('S-2');
  if (input.byteLength < 512 || !isCfb(input)) fail();
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);

  const major = view.getUint16(0x1a, true);
  const byteOrder = view.getUint16(0x1c, true);
  const sectorShift = view.getUint16(0x1e, true);
  const miniShift = view.getUint16(0x20, true);
  if (byteOrder !== 0xfffe || miniShift !== 6) fail();
  let sectorSize: 512 | 4096;
  if (major === 3 && sectorShift === 9) sectorSize = 512;
  else if (major === 4 && sectorShift === 12) sectorSize = 4096;
  else fail();
  if (input.byteLength < sectorSize) fail();

  const numFatSectors = view.getUint32(0x2c, true);
  const firstDirSector = view.getUint32(0x30, true);
  const miniCutoff = view.getUint32(0x38, true);
  const firstMiniFat = view.getUint32(0x3c, true);
  const numMiniFat = view.getUint32(0x40, true);
  const firstDifat = view.getUint32(0x44, true);
  const numDifat = view.getUint32(0x48, true);
  if (miniCutoff !== 4096) fail();

  const sectorCount = Math.floor((input.byteLength - sectorSize) / sectorSize);
  const maxChain = Math.ceil(input.byteLength / sectorSize);
  if (numFatSectors > maxChain || numMiniFat > maxChain || numDifat > maxChain) fail();
  const io: SectorIo = { sectorSize, sectorCount, view, bytes: input };
  const perSector = sectorSize / 4;

  // DIFAT: 헤더 109개 + DIFAT 섹터 체인 (각 섹터 마지막 4B = 다음 DIFAT 섹터)
  const fatSids: number[] = [];
  for (let i = 0; i < HEADER_DIFAT_COUNT && fatSids.length < numFatSectors; i++) {
    const sid = view.getUint32(0x4c + i * 4, true);
    if (sid === FREESECT) break;
    fatSids.push(sid);
  }
  let difat = firstDifat;
  const difatSeen = new Set<number>();
  while (fatSids.length < numFatSectors) {
    if (difat === ENDOFCHAIN || difat === FREESECT || difatSeen.has(difat) || difatSeen.size >= numDifat) fail();
    difatSeen.add(difat);
    const off = sectorOffset(io, difat);
    for (let i = 0; i < perSector - 1 && fatSids.length < numFatSectors; i++) {
      const sid = view.getUint32(off + i * 4, true);
      if (sid === FREESECT) fail();
      fatSids.push(sid);
    }
    difat = view.getUint32(off + (perSector - 1) * 4, true);
  }
  if (fatSids.length !== numFatSectors || new Set(fatSids).size !== fatSids.length) fail();

  const fat = new Uint32Array(numFatSectors * perSector);
  fatSids.forEach((sid, k) => {
    const off = sectorOffset(io, sid);
    for (let i = 0; i < perSector; i++) fat[k * perSector + i] = view.getUint32(off + i * 4, true);
  });
  for (const sid of fatSids) if (sid < fat.length && fat[sid] !== FATSECT) fail();
  for (const sid of difatSeen) if (sid < fat.length && fat[sid] !== DIFSECT) fail();
  const owners = new SectorOwners();
  const miniOwners = new SectorOwners();
  owners.claim(fatSids, '\0fat');
  owners.claim([...difatSeen], '\0difat');

  // 디렉터리
  const dirSids = walkChain(firstDirSector, fat, maxChain);
  if (dirSids.length === 0) fail();
  owners.claim(dirSids, '\0dir');
  const entriesPerSector = sectorSize / DIR_ENTRY_BYTES;
  const totalDirSlots = dirSids.length * entriesPerSector;
  interface RawEntry { name: string; type: number; left: number; right: number; child: number; start: number; size: number }
  const raw: (RawEntry | null)[] = [];
  let used = 0;
  for (let n = 0; n < totalDirSlots; n++) {
    const off = sectorOffset(io, dirSids[Math.floor(n / entriesPerSector)]) + (n % entriesPerSector) * DIR_ENTRY_BYTES;
    const type = input[off + 0x42];
    if (type === 0) { raw.push(null); continue; }
    if (type !== 1 && type !== 2 && type !== 5) fail();
    if (used >= limits.maxCfbStreams) fail('S-2');
    used++;
    const sizeHigh = view.getUint32(off + 0x7c, true);
    const sizeLow = view.getUint32(off + 0x78, true);
    // v3는 상위 32비트를 무시해야 하나(규격), 상한 검사 목적상 v4에서는 0 이어야 한다.
    if (sectorSize === 4096 && sizeHigh !== 0) fail('S-2');
    raw.push({
      name: decodeName(input, off, view.getUint16(off + 0x40, true)),
      type,
      left: view.getUint32(off + 0x44, true),
      right: view.getUint32(off + 0x48, true),
      child: view.getUint32(off + 0x4c, true),
      start: view.getUint32(off + 0x74, true),
      size: sizeLow,
    });
  }
  const root = raw[0];
  if (!root || root.type !== 5) fail();

  // 트리 순회 (각 sid 1회만 방문)
  const visited = new Set<number>([0]);
  const entries: CfbEntry[] = [];
  const byPath = new Map<string, RawEntry>();
  const stack: Array<{ sid: number; prefix: string; depth: number }> = [];
  if (root.child !== NOSTREAM) stack.push({ sid: root.child, prefix: '', depth: 1 });
  while (stack.length) {
    const { sid, prefix, depth } = stack.pop()!;
    if (sid === NOSTREAM) continue;
    const e = sid < raw.length ? raw[sid] : null;
    if (!e || e.type === 5 || visited.has(sid) || depth > 64) fail();
    visited.add(sid);
    const path = prefix + e.name;
    if (byPath.has(path)) fail(); // LOW-334-5: 같은 경로 중복 거부
    if (e.type === 2 && e.size > limits.maxCfbStreamBytes) fail('S-2');
    entries.push({ path, name: e.name, type: e.type === 1 ? 'storage' : 'stream', size: e.type === 2 ? e.size : 0 });
    byPath.set(path, e);
    // MED-334-3: 형제는 같은 저장소 안이므로 깊이를 늘리지 않는다.
    if (e.left !== NOSTREAM) stack.push({ sid: e.left, prefix, depth });
    if (e.right !== NOSTREAM) stack.push({ sid: e.right, prefix, depth });
    if (e.type === 1 && e.child !== NOSTREAM) stack.push({ sid: e.child, prefix: path + '/', depth: depth + 1 });
  }

  // 미니 스트림 (지연 로드)
  let miniCache: { miniFat: Uint32Array; miniData: Uint8Array } | null = null;
  const loadMini = () => {
    if (miniCache) return miniCache;
    const mfSids = walkChain(firstMiniFat, fat, maxChain);
    if (mfSids.length !== numMiniFat) fail();
    owners.claim(mfSids, '\0minifat');
    const miniFat = new Uint32Array(mfSids.length * perSector);
    mfSids.forEach((sid, k) => {
      const off = sectorOffset(io, sid);
      for (let i = 0; i < perSector; i++) miniFat[k * perSector + i] = view.getUint32(off + i * 4, true);
    });
    const miniData = readChained(root.start, root.size, fat, sectorSize, (sid) => input.subarray(sectorOffset(io, sid), sectorOffset(io, sid) + sectorSize), maxChain, (c) => owners.claim(c, '\0ministream'));
    miniCache = { miniFat, miniData };
    return miniCache;
  };

  return {
    sectorSize,
    entries,
    readStream(path: string): Uint8Array | null {
      const e = byPath.get(path);
      if (!e || e.type !== 2) return null;
      if (e.size === 0) return new Uint8Array(0);
      if (e.size < miniCutoff) {
        const { miniFat, miniData } = loadMini();
        const miniCount = Math.floor(miniData.byteLength / 64);
        return readChained(e.start, e.size, miniFat, 64, (sid) => {
          if (sid >= miniCount) fail();
          return miniData.subarray(sid * 64, sid * 64 + 64);
        }, Math.ceil(input.byteLength / 64), (c) => miniOwners.claim(c, path));
      }
      return readChained(e.start, e.size, fat, sectorSize, (sid) => input.subarray(sectorOffset(io, sid), sectorOffset(io, sid) + sectorSize), maxChain, (c) => owners.claim(c, path));
    },
  };
}

function readChained(
  start: number,
  size: number,
  table: Uint32Array,
  unit: number,
  get: (sid: number) => Uint8Array,
  maxLen: number,
  claim: (chain: number[]) => void,
): Uint8Array {
  const need = Math.ceil(size / unit);
  const chain = walkChain(start, table, Math.min(maxLen, need));
  if (chain.length < need) fail();
  claim(chain);
  const out = new Uint8Array(size);
  for (let i = 0; i < chain.length; i++) {
    const part = get(chain[i]);
    const n = Math.min(unit, size - i * unit);
    out.set(part.subarray(0, n), i * unit);
  }
  return out;
}
