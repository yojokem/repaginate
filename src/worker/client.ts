// Web Worker 8초 워치독 · 제로카피 · 30회 자동 리사이클 클라이언트 (#298)
// #238(Transferable 제로카피 · 8,000 ms 워치독), #262(.wasm.bin 로더), #267(에러 6종),
// #294(30회 컴파일 후 Worker 재기동 플랜 B)를 단일 클라이언트로 통합.
export const WATCHDOG_MS = 8_000; // 85-클로드B 통일 워치독 기준
export const MAX_COMPILES_BEFORE_RECYCLE = 30; // #294 메모리 누적 방지

export interface CompileResult {
  pdf: Uint8Array;
  elapsedMs: number;
}

interface WorkerResponse {
  jobId: number;
  ok: boolean;
  pdf?: Uint8Array;
  elapsedMs?: number;
  error?: string;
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
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;

      const cleanup = () => {
        if (timer !== undefined) clearTimeout(timer);
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
      };

      const onMessage = (ev: MessageEvent) => {
        const msg = ev.data as WorkerResponse;
        if (msg.jobId !== id || settled) return;
        settled = true;
        cleanup();
        if (msg.ok && msg.pdf) {
          this.compileCount++;
          resolve({ pdf: msg.pdf, elapsedMs: msg.elapsedMs ?? 0 });
        } else {
          reject(new Error(msg.error ?? 'SYNTAX_PARSE_ERROR'));
        }
      };

      // 100-클로드B F10: 워커 error(wasm·폰트 로드 실패)는 8초를 기다리지 않고 즉시 ASSET_LOAD_FAILED로 거절
      const onError = () => {
        if (settled) return;
        settled = true;
        cleanup();
        if (this.worker === worker) this.reset(); // 깨진 워커는 폐기 — 다음 compile에서 자동 재생성
        reject(new Error('ASSET_LOAD_FAILED'));
      };

      // 100-클로드B F10: job별 워커 인스턴스를 식별 — 이전 작업 타이머가 새 워커를 종료하지 않는다
      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        if (this.worker === worker) this.reset(); // 행(hang) 워커 즉시 강제 종료 후 자동 재생성 준비
        reject(new Error('COMPILE_TIMEOUT'));
      }, WATCHDOG_MS);

      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      worker.postMessage({ type: 'COMPILE', jobId: id, typstSource });
    });
  }

  reset(): void {
    this.worker?.terminate();
    this.worker = null;
    this.compileCount = 0;
  }
}
