// 0140: .hwp(5.0 바이너리) 본문 어댑터. cfb-guard(OLE2 상한 검사) + hwp5-bodytext(PARA_TEXT 추출)를 잇는다.
// 네트워크 0(S-1) · 압축 해제는 브라우저 내장 DecompressionStream('deflate-raw')만, 상한 초과 즉시 중단(S-2).
import { readCfb } from './cfb-guard';
import { extractHwp5Text, type Inflate } from './hwp5-bodytext';
import { DocImportSecurityError, type DocImportLimits, type HwpxEngineAdapter } from './types';

export const inflateRawCapped: Inflate = async (compressed, maxBytes) => {
  if (typeof DecompressionStream !== 'function') throw new DocImportSecurityError('UNSUPPORTED_BROWSER', 'S-2');
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const reader = ds.readable.getReader();
  void (async () => {
    try {
      await writer.write(compressed as unknown as BufferSource);
      await writer.close();
    } catch {
      // reader.cancel() 뒤 파이프 종료는 무시(오류는 읽기 측에서 수렴)
    }
  })();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (!value || value.byteLength === 0) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new DocImportSecurityError('INPUT_TOO_LARGE', 'S-2');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.byteLength;
  }
  return out;
};

export function createHwp5Adapter(limits?: Partial<DocImportLimits>, inflate: Inflate = inflateRawCapped): HwpxEngineAdapter {
  return {
    name: 'repaginate-hwp5-bodytext',
    license: 'MIT',
    parseHwp5Binary: async (bytes: Uint8Array) => (await extractHwp5Text(readCfb(bytes, limits), inflate, limits)).markdown,
  };
}
