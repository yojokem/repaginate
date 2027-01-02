// Web Worker 8초 워치독 · 제로카피 · 30회 자동 리사이클 클라이언트 (#298)
// #238(Transferable 제로카피 · 8,000 ms 워치독), #262(.wasm.bin 로더), #267(에러 6종),
// #294(30회 컴파일 후 Worker 재기동 플랜 B)를 단일 클라이언트로 통합.
import { needsCjk } from '../lib/cjk-fonts';

export const WATCHDOG_MS = 8_000; // 85-클로드B 통일 워치독 기준
export const CJK_WATCHDOG_MS = 30_000; // 처음 한 번 글꼴(약 3 MB)을 받는 시간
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
  // 115-클로드B P3: reset() 시 대기 중 컴파일 Promise를 즉시 WORKER_RESET으로 거절해 8초 watchdog 타이머를 정리한다.
  private readonly pendingCancels = new Set<() => void>();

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
      let cancelOnReset: () => void = () => {};

      const cleanup = () => {
        if (timer !== undefined) clearTimeout(timer);
        this.pendingCancels.delete(cancelOnReset);
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
      };

      cancelOnReset = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('WORKER_RESET')); // P3: reset() 호출 시 8초 watchdog을 기다리지 않고 즉시 정리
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
      }, needsCjk(typstSource) ? CJK_WATCHDOG_MS : WATCHDOG_MS);

      this.pendingCancels.add(cancelOnReset);
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      worker.postMessage({ type: 'COMPILE', jobId: id, typstSource });
    });
  }

  reset(): void {
    this.worker?.terminate();
    this.worker = null;
    this.compileCount = 0;
    // P3: 대기 중인 모든 컴파일을 WORKER_RESET으로 즉시 거절하고 각 job의 8초 타이머를 해제한다.
    const cancels = [...this.pendingCancels];
    this.pendingCancels.clear();
    for (const cancel of cancels) cancel();
  }
}
