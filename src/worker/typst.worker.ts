/// <reference lib="webworker" />
// Typst-WASM Web Worker 컴파일러 (#301 본체 · ed1e5a9 src/worker/client.ts 메시지 계약 정합)
// - 요청: { type: 'COMPILE', jobId, typstSource }
// - 응답: { jobId, ok: true, pdf, elapsedMs } | { jobId, ok: false, error }
// - #262: Cloudflare Edge 이중 gzip 해제 방어(.wasm.bin + content-encoding 분기) + Transferable 제로카피([pdf.buffer])
// - 17-2 #301 본체를 @myriaddreamin/typst.ts 0.7.0 실 API에 맞춰 정합(아래 3곳):
//   ① loadFonts는 패키지 루트(@myriaddreamin/typst.ts)에서 export 된다(index.mjs/index.d.mts).
//   ② compile() 반환 타입은 Uint8Array가 아니라 CompileResult<Uint8Array, D> = { result?, diagnostics? }.
//   ③ 형식 지정은 문자열 'pdf'가 아니라 CompileFormatEnum.pdf (@myriaddreamin/typst.ts/compiler).
import { createTypstCompiler, loadFonts, type TypstCompiler } from '@myriaddreamin/typst.ts';
import { CompileFormatEnum } from '@myriaddreamin/typst.ts/compiler';
import { CJK_FONTS, fetchVerifiedFont, needsCjk } from '../lib/cjk-fonts';

const WASM_BIN_URL = '/assets/typst-compiler-0.7.0.wasm.bin'; // #260·#262 서빙 경로(정적 배포물, 리포에는 아직 미생성)
// 101-피클 §3-4 확정 경로: public/fonts/ → 서빙 URL /fonts/ (scripts/fonts/* 실제 파일명과 일치)
const REQUIRED_FONTS = [
  '/fonts/RepaginateSansKR-Regular.ttf',
  '/fonts/RepaginateSansKR-Bold.ttf',
] as const;
const OPTIONAL_FONTS = ['/fonts/RepaginateMono-Regular.ttf'] as const; // #261 서브셋 미생성 상태 — 404 시 폴백

let compilerPromise: Promise<TypstCompiler> | null = null;
let compilerHasCjk = false; // 글꼴은 초기화 때만 넣을 수 있어, 처음 필요해지면 컴파일러를 한 번 다시 만든다

async function fetchWasmBytes(): Promise<ArrayBuffer> {
  // 104-클로드B N8: 헤더 비의존 매직 바이트 판별 — Edge/브라우저 캐시로 content-encoding 헤더와
  // 실제 바이트가 어긋나도 SYNTAX_PARSE_ERROR 오분류 없이 원시 WASM/gzip을 구분한다.
  const res = await fetch(WASM_BIN_URL, { cache: 'force-cache' });
  if (!res.ok) throw new Error('ASSET_LOAD_FAILED');
  const raw = await res.arrayBuffer();
  const h = new Uint8Array(raw, 0, Math.min(4, raw.byteLength));
  // 1) 이미 원시 WASM (\0asm = 00 61 73 6d)이면 그대로 사용
  if (h[0] === 0x00 && h[1] === 0x61 && h[2] === 0x73 && h[3] === 0x6d) {
    return raw;
  }
  // 2) gzip 매직 바이트 (1f 8b)이면 DecompressionStream으로 해제
  if (h[0] === 0x1f && h[1] === 0x8b) {
    if (typeof DecompressionStream === 'undefined') throw new Error('UNSUPPORTED_BROWSER');
    const ds = new DecompressionStream('gzip');
    const inflated = new Response(new Blob([raw]).stream().pipeThrough(ds));
    return inflated.arrayBuffer();
  }
  throw new Error('ASSET_LOAD_FAILED'); // 손상·HTML 오류 페이지 등은 ASSET_LOAD_FAILED로 고정
}

async function fetchFontBytes(url: string, required: boolean): Promise<Uint8Array | null> {
  const res = await fetch(url, { cache: 'force-cache' });
  if (!res.ok) {
    if (required) throw new Error('ASSET_LOAD_FAILED');
    return null;
  }
  return new Uint8Array(await res.arrayBuffer());
}

async function getCompiler(withCjk: boolean): Promise<TypstCompiler> {
  if (withCjk && !compilerHasCjk) compilerPromise = null;
  if (!compilerPromise) {
    compilerHasCjk = withCjk;
    compilerPromise = (async () => {
      const [wasmBytes, reqFonts, optFonts, cjkFonts] = await Promise.all([
        fetchWasmBytes(),
        Promise.all(REQUIRED_FONTS.map((u) => fetchFontBytes(u, true))),
        Promise.all(OPTIONAL_FONTS.map((u) => fetchFontBytes(u, false))),
        Promise.all(withCjk ? CJK_FONTS.map((f) => fetchVerifiedFont(f)) : []),
      ]);
      if (cjkFonts.some((b) => b === null)) compilerHasCjk = false; // 못 받았으면 다음 요청에서 다시 시도
      const fontBuffers = [...reqFonts, ...optFonts, ...cjkFonts].filter((b): b is Uint8Array => b !== null);
      const compiler = createTypstCompiler();
      await compiler.init({
        getModule: () => WebAssembly.compile(wasmBytes),
        beforeBuild: [loadFonts(fontBuffers, { assets: false })], // 외부 CDN 0바이트 강제(기본 text 에셋 preload 차단)
      });
      return compiler;
    })().catch((err) => {
      compilerHasCjk = false;
      compilerPromise = null; // 실패 시 다음 요청에서 재시도 가능
      throw err;
    });
  }
  return compilerPromise;
}

self.addEventListener('message', async (ev: MessageEvent) => {
  const msg = ev.data as { type?: string; jobId?: number; typstSource?: string };
  if (msg.type !== 'COMPILE' || typeof msg.jobId !== 'number' || typeof msg.typstSource !== 'string') {
    return;
  }
  const { jobId, typstSource } = msg;
  const started = performance.now();
  try {
    const compiler = await getCompiler(needsCjk(typstSource));
    compiler.addSource('/main.typ', typstSource);
    const compiled = await compiler.compile({
      mainFilePath: '/main.typ',
      format: CompileFormatEnum.pdf,
    });
    const pdf = compiled.result; // 0.7.0: CompileResult<Uint8Array>의 result 필드
    if (!(pdf instanceof Uint8Array) || pdf.byteLength === 0) {
      self.postMessage({ jobId, ok: false, error: 'SYNTAX_PARSE_ERROR' });
      return;
    }
    const elapsedMs = performance.now() - started;
    self.postMessage({ jobId, ok: true, pdf, elapsedMs }, [pdf.buffer]); // Transferable 제로카피
  } catch (err) {
    const code =
      err instanceof Error && (err.message === 'ASSET_LOAD_FAILED' || err.message === 'UNSUPPORTED_BROWSER')
        ? err.message
        : 'SYNTAX_PARSE_ERROR';
    self.postMessage({ jobId, ok: false, error: code });
  }
});
