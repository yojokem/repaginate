import {
  DocImportSecurityError,
  resolveLimits,
  type DocImportLimits,
} from './types';

const ZIP_LOCAL_MAGIC = 0x04034b50; // PK\x03\x04 (LE)
const ZIP_CENTRAL_MAGIC = 0x02014b50; // PK\x01\x02 (LE)
const ZIP_EOCD_MAGIC = 0x06054b50; // PK\x05\x06 (LE)
const ZIP64_EOCD_LOCATOR = 0x07064b50; // PK\x06\x07 (LE)

/** S-4: 내장 바이너리·중첩 압축·매크로·SVG 이미지 파트 접근 차단 정규식 */
const FORBIDDEN_EMBEDDED_PART_RE =
  /(^|\/)(embeddings\/|oleObject|vbaProject\.bin|BinData\/|ppt\/media\/|media\/)|(\.(zip|bin|ole|exe|dll|svg))$/i;

const MACRO_PART_RE = /(^|\/)vbaProject\.bin$/i;

export interface ZipCentralEntry {
  name: string;
  compressionMethod: number;
  gpFlag: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  /** 0193: 상위 16비트는 유닉스 파일 종류(심링크 판별용) */
  externalAttributes: number;
}

export interface GuardedZipArchive {
  listEntries(): readonly ZipCentralEntry[];
  hasEntry(name: string): boolean;
  /** 0193: 로컬 헤더의 이름이 중앙 디렉터리와 바이트까지 같은지 */
  localNameMatches(name: string): boolean;
  /** S-2 스트리밍 누적 감시 + S-4 허용 파트 검증 후 UTF-8 텍스트를 추출한다. */
  extractTextPart(name: string, maxPartBytes?: number): Promise<string>;
}

const STRICT_UTF8 = new TextDecoder('utf-8', { fatal: true });

/** S-3: 경로 조작(`..`, 절대경로, `\`, NUL, 빈 세그먼트) 검사 */
export function validateSafeEntryPath(name: string): string {
  if (!name || name.length > 512) {
    throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-3');
  }
  if (name.includes('\u0000') || name.includes('\\')) {
    throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-3');
  }
  if (name.startsWith('/') || /^[a-zA-Z]:/.test(name)) {
    throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-3');
  }
  const segments = name.split('/');
  for (const seg of segments) {
    if (seg === '..' || seg === '.') {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-3');
    }
  }
  return name.normalize('NFC');
}

function findEocdOffset(bytes: Uint8Array, view: DataView): number {
  const minOffset = Math.max(0, bytes.byteLength - 65_557);
  for (let pos = bytes.byteLength - 22; pos >= minOffset; pos--) {
    if (view.getUint32(pos, true) === ZIP_EOCD_MAGIC) {
      const commentLen = view.getUint16(pos + 20, true);
      if (pos + 22 + commentLen === bytes.byteLength) {
        return pos;
      }
    }
  }
  throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
}

function checkCompressionRatio(
  compressedSize: number,
  uncompressedSize: number,
  limits: DocImportLimits,
): void {
  if (uncompressedSize === 0) return;
  if (compressedSize === 0) {
    throw new DocImportSecurityError('INPUT_TOO_LARGE', 'S-2');
  }
  // 소형 메타 파트(64 B 미만 압축본) 오탐을 막되 실제 비율이 100:1을 넘으면 즉시 차단
  const denominator = Math.max(64, compressedSize);
  if (uncompressedSize / denominator > limits.maxCompressionRatio) {
    throw new DocImportSecurityError('INPUT_TOO_LARGE', 'S-2');
  }
}

async function inflateRawBounded(
  compressed: Uint8Array,
  maxBytes: number,
  limits: DocImportLimits,
  onChunkBytes: (delta: number) => void,
): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'function') {
    throw new DocImportSecurityError('UNSUPPORTED_BROWSER', 'S-2');
  }

  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();

  // 쓰기 측 비동기 공급 (에러는 읽기 측에서 수렴)
  const writePromise = (async () => {
    try {
      await writer.write(compressed as unknown as BufferSource);
      await writer.close();
    } catch {
      // reader.cancel() 호출 시 발생하는 파이프 종료 무시
    }
  })();

  const chunks: Uint8Array[] = [];
  let entryTotal = 0;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      entryTotal += value.byteLength;
      onChunkBytes(value.byteLength);

      // S-2: 스트리밍 해제 중 단일 파트/엔트리 상한 또는 압축비 100:1 초과 시 즉시 중단
      if (
        entryTotal > maxBytes ||
        entryTotal > limits.maxEntryUncompressedBytes ||
        entryTotal / Math.max(64, compressed.byteLength) > limits.maxCompressionRatio
      ) {
        await reader.cancel();
        throw new DocImportSecurityError('INPUT_TOO_LARGE', 'S-2');
      }
      chunks.push(value);
    }
  } catch (err) {
    try {
      await reader.cancel();
    } catch {
      // ignore
    }
    await writePromise;
    if (err instanceof DocImportSecurityError) throw err;
    throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-2');
  }

  await writePromise;

  const out = new Uint8Array(entryTotal);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

/**
 * 187-클로드B S-2 · S-3 · S-4 · S-10:
 * 압축 해제 전 중앙 디렉터리 전수 검사와 스트리밍 누적 바이트 차단을 수행하는 로컬 ZIP 가드.
 */
export function inspectAndOpenZip(
  bytes: Uint8Array,
  limitOverrides?: Partial<DocImportLimits>,
): GuardedZipArchive {
  const limits = resolveLimits(limitOverrides);

  // S-10: 0바이트 거부
  if (bytes.byteLength === 0) {
    throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
  }
  // S-2: 입력 30 MB 상한 검사
  if (bytes.byteLength > limits.maxArchiveBytes) {
    throw new DocImportSecurityError('INPUT_TOO_LARGE', 'S-2');
  }
  if (bytes.byteLength < 22) {
    throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // S-10: 매직 바이트 PK\x03\x04 확인 (OLE2 암호화 패키지 D0CF11E0 및 위장 파일 차단)
  if (view.getUint32(0, true) !== ZIP_LOCAL_MAGIC) {
    throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
  }

  const eocdOffset = findEocdOffset(bytes, view);
  if (eocdOffset >= 20 && view.getUint32(eocdOffset - 20, true) === ZIP64_EOCD_LOCATOR) {
    // 30 MB 이하 표준 문서에서 ZIP64 구조는 비정상/폭탄 시그니처로 간주해 거부
    throw new DocImportSecurityError('INPUT_TOO_LARGE', 'S-2');
  }

  const diskNo = view.getUint16(eocdOffset + 4, true);
  const cdDiskNo = view.getUint16(eocdOffset + 6, true);
  if (diskNo !== 0 || cdDiskNo !== 0) {
    throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  // S-2: 엔트리 개수 ≤ 2,000 검사
  if (totalEntries > limits.maxEntryCount) {
    throw new DocImportSecurityError('INPUT_TOO_LARGE', 'S-2');
  }
  if (cdOffset + cdSize > eocdOffset) {
    throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
  }

  const entries: ZipCentralEntry[] = [];
  const entryByExactName = new Map<string, ZipCentralEntry>();
  const normalizedNames = new Set<string>();
  let totalDeclaredUncompressed = 0;
  let ptr = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (ptr + 46 > eocdOffset || view.getUint32(ptr, true) !== ZIP_CENTRAL_MAGIC) {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
    }

    const gpFlag = view.getUint16(ptr + 8, true);
    const compressionMethod = view.getUint16(ptr + 10, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const uncompressedSize = view.getUint32(ptr + 24, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const externalAttributes = view.getUint32(ptr + 38, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);

    const nameEnd = ptr + 46 + nameLen;
    const recordEnd = nameEnd + extraLen + commentLen;
    if (recordEnd > eocdOffset) {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
    }

    // S-10: ZIP 암호화 비트(bit 0 전통 암호화, bit 6 강력 암호화, method 99 WinZip AES) 즉시 거부
    if ((gpFlag & 0x0001) !== 0 || (gpFlag & 0x0040) !== 0 || compressionMethod === 99) {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
    }

    let rawName: string;
    try {
      rawName = STRICT_UTF8.decode(bytes.subarray(ptr + 46, nameEnd));
    } catch {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-3');
    }

    const safeName = validateSafeEntryPath(rawName);

    // S-3: 대소문자·유니코드 정규화 중복 엔트리명 거부
    const canonicalKey = safeName.toLowerCase();
    if (normalizedNames.has(canonicalKey)) {
      throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-3');
    }
    normalizedNames.add(canonicalKey);

    // S-4 · S-10: 매크로 포함 문서(vbaProject.bin / .pptm 위장) 거부
    if (MACRO_PART_RE.test(safeName)) {
      throw new DocImportSecurityError('UNSUPPORTED_BROWSER', 'S-10');
    }

    // ZIP64 센티널(0xFFFFFFFF) 또는 단일 엔트리 20 MB 상한 초과 거부
    if (
      compressedSize === 0xffffffff ||
      uncompressedSize === 0xffffffff ||
      uncompressedSize > limits.maxEntryUncompressedBytes
    ) {
      throw new DocImportSecurityError('INPUT_TOO_LARGE', 'S-2');
    }

    totalDeclaredUncompressed += uncompressedSize;
    if (totalDeclaredUncompressed > limits.maxTotalUncompressedBytes) {
      throw new DocImportSecurityError('INPUT_TOO_LARGE', 'S-2');
    }

    checkCompressionRatio(compressedSize, uncompressedSize, limits);

    const entry: ZipCentralEntry = {
      name: safeName,
      compressionMethod,
      gpFlag,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
      externalAttributes,
    };
    entries.push(entry);
    entryByExactName.set(safeName, entry);
    ptr = recordEnd;
  }

  let archiveStreamedBytes = 0;
  const addArchiveStreamedBytes = (delta: number) => {
    archiveStreamedBytes += delta;
    if (archiveStreamedBytes > limits.maxTotalUncompressedBytes) {
      throw new DocImportSecurityError('INPUT_TOO_LARGE', 'S-2');
    }
  };

  return {
    listEntries: () => entries,
    hasEntry: (name: string) => entryByExactName.has(name),
    localNameMatches(name: string): boolean {
      const lfh = entryByExactName.get(name)?.localHeaderOffset;
      if (lfh === undefined || lfh + 30 > bytes.byteLength || view.getUint32(lfh, true) !== ZIP_LOCAL_MAGIC) return false;
      const end = lfh + 30 + view.getUint16(lfh + 26, true);
      if (end > bytes.byteLength) return false;
      try {
        return STRICT_UTF8.decode(bytes.subarray(lfh + 30, end)).normalize('NFC') === name;
      } catch {
        return false;
      }
    },
    async extractTextPart(name: string, maxPartBytes = limits.maxXmlPartBytes): Promise<string> {
      if (FORBIDDEN_EMBEDDED_PART_RE.test(name)) {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-4');
      }
      const entry = entryByExactName.get(name);
      if (!entry) {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
      }
      if (entry.uncompressedSize > maxPartBytes) {
        throw new DocImportSecurityError('INPUT_TOO_LARGE', 'S-6');
      }

      const lfh = entry.localHeaderOffset;
      if (lfh + 30 > bytes.byteLength || view.getUint32(lfh, true) !== ZIP_LOCAL_MAGIC) {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
      }
      const localGpFlag = view.getUint16(lfh + 6, true);
      const localMethod = view.getUint16(lfh + 8, true);
      const localNameLen = view.getUint16(lfh + 26, true);
      const localExtraLen = view.getUint16(lfh + 28, true);

      // 중앙 디렉터리 vs 로컬 헤더 불일치·암호화 위조 차단
      if ((localGpFlag & 0x0001) !== 0 || (localGpFlag & 0x0040) !== 0 || localMethod !== entry.compressionMethod) {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
      }

      const dataStart = lfh + 30 + localNameLen + localExtraLen;
      const dataEnd = dataStart + entry.compressedSize;
      if (dataEnd > cdOffset || dataEnd > bytes.byteLength) {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-10');
      }

      const compressedSlice = bytes.subarray(dataStart, dataEnd);
      let rawBytes: Uint8Array;

      if (entry.compressionMethod === 0) {
        if (compressedSlice.byteLength > maxPartBytes) {
          throw new DocImportSecurityError('INPUT_TOO_LARGE', 'S-6');
        }
        addArchiveStreamedBytes(compressedSlice.byteLength);
        rawBytes = compressedSlice;
      } else if (entry.compressionMethod === 8) {
        rawBytes = await inflateRawBounded(
          compressedSlice,
          maxPartBytes,
          limits,
          addArchiveStreamedBytes,
        );
      } else {
        throw new DocImportSecurityError('UNSUPPORTED_BROWSER', 'S-10');
      }

      try {
        return STRICT_UTF8.decode(rawBytes);
      } catch {
        throw new DocImportSecurityError('SYNTAX_PARSE_ERROR', 'S-5');
      }
    },
  };
}
