// Web Worker 8초 워치독 · 제로카피 · 30회 자동 리사이클 클라이언트 (#298)
// #238(Transferable 제로카피 · 8,000 ms 워치독), #262(.wasm.bin 로더), #267(에러 6종),
// #294(30회 컴파일 후 Worker 재기동 플랜 B)를 단일 클라이언트로 통합.
export const WATCHDOG_MS = 8_000; // 85-클로드B 통일 워치독 기준
export const MAX_COMPILES_BEFORE_RECYCLE = 30; // #294 메모리 누적 방지

export interface CompileResult {
  pdf: Uint8Array;
  elapsedMs: number;
}

export class TypstWorkerClient {
  private worker: Worker | null = null;
  private jobId = 0;
  private compileCount = 0;

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('./typst.worker.ts', import.meta.url), { type: 'module' });
      this.compileCount = 0;
    }
    return this.worker;
  }

  async compile(typstSource: string): Promise<CompileResult> {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('UNSUPPORTED_BROWSER'); // 87-클로드B §3
    }
    if (this.compileCount >= MAX_COMPILES_BEFORE_RECYCLE) {
      this.reset();
    }
    const worker = this.ensureWorker();
    const id = ++this.jobId;

    return new Promise<CompileResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.reset(); // 행(hang) 워커 즉시 강제 종료 후 자동 재생성 준비
        reject(new Error('COMPILE_TIMEOUT'));
      }, WATCHDOG_MS);

      const onMessage = (ev: MessageEvent) => {
        const msg = ev.data as { jobId: number; ok: boolean; pdf?: Uint8Array; elapsedMs?: number; error?: string };
        if (msg.jobId !== id) return;
        clearTimeout(timer);
        worker.removeEventListener('message', onMessage);
        if (msg.ok && msg.pdf) {
          this.compileCount++;
          resolve({ pdf: msg.pdf, elapsedMs: msg.elapsedMs ?? 0 });
        } else {
          reject(new Error(msg.error ?? 'SYNTAX_PARSE_ERROR'));
        }
      };

      worker.addEventListener('message', onMessage);
      worker.postMessage({ type: 'COMPILE', jobId: id, typstSource });
    });
  }

  reset(): void {
    this.worker?.terminate();
    this.worker = null;
    this.compileCount = 0;
  }
}
