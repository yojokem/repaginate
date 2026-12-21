import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import {
  TypstWorkerClient,
  WATCHDOG_MS,
  MAX_COMPILES_BEFORE_RECYCLE,
} from '../../src/worker/client';

class FakeWorker {
  static instances: FakeWorker[] = [];
  listeners = new Set<(ev: MessageEvent) => void>();
  errorListeners = new Set<(ev: Event) => void>();
  posted: Array<{ type: string; jobId: number; typstSource: string }> = [];
  terminated = false;
  url: URL;
  opts?: WorkerOptions;

  constructor(url: URL, opts?: WorkerOptions) {
    this.url = url;
    this.opts = opts;
    FakeWorker.instances.push(this);
  }
  addEventListener(type: string, fn: (ev: never) => void) {
    if (type === 'message') this.listeners.add(fn as (ev: MessageEvent) => void);
    if (type === 'error') this.errorListeners.add(fn as (ev: Event) => void);
  }
  removeEventListener(type: string, fn: (ev: never) => void) {
    if (type === 'message') this.listeners.delete(fn as (ev: MessageEvent) => void);
    if (type === 'error') this.errorListeners.delete(fn as (ev: Event) => void);
  }
  postMessage(msg: { type: string; jobId: number; typstSource: string }) {
    this.posted.push(msg);
  }
  terminate() {
    this.terminated = true;
  }
  emit(data: unknown) {
    for (const fn of [...this.listeners]) fn({ data } as MessageEvent);
  }
  emitError() {
    for (const fn of [...this.errorListeners]) fn({} as Event);
  }
}

describe('TypstWorkerClient (#298)', () => {
  beforeEach(() => {
    FakeWorker.instances = [];
    vi.useFakeTimers();
    vi.stubGlobal('Worker', FakeWorker as unknown as typeof Worker);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('8초 워치독·30회 리사이클 상수를 유지한다', () => {
    expect(WATCHDOG_MS).toBe(8_000);
    expect(MAX_COMPILES_BEFORE_RECYCLE).toBe(30);
  });

  it('COMPILE 메시지를 보내고 응답 jobId의 PDF를 반환한다', async () => {
    const client = new TypstWorkerClient();
    const p = client.compile('= 제목');
    const w = FakeWorker.instances[0];
    expect(w.posted[0]).toEqual({ type: 'COMPILE', jobId: 1, typstSource: '= 제목' });

    const pdf = new Uint8Array([37, 80, 68, 70]);
    w.emit({ jobId: 1, ok: true, pdf, elapsedMs: 12 });
    await expect(p).resolves.toEqual({ pdf, elapsedMs: 12 });
  });

  it('다른 jobId 응답은 무시한다', async () => {
    const client = new TypstWorkerClient();
    const p = client.compile('= 제목');
    const w = FakeWorker.instances[0];
    w.emit({ jobId: 999, ok: true, pdf: new Uint8Array([0]), elapsedMs: 1 });
    const pdf = new Uint8Array([1]);
    w.emit({ jobId: 1, ok: true, pdf, elapsedMs: 3 });
    await expect(p).resolves.toEqual({ pdf, elapsedMs: 3 });
  });

  it('성공 응답의 error 코드를 그대로 거절한다', async () => {
    const client = new TypstWorkerClient();
    const p = client.compile('= 깨진');
    const pAssert = expect(p).rejects.toThrow('SYNTAX_PARSE_ERROR');
    FakeWorker.instances[0].emit({ jobId: 1, ok: false });
    await pAssert;
  });

  it('8,000 ms 안에 응답이 없으면 워커를 종료하고 COMPILE_TIMEOUT으로 거절한다', async () => {
    const client = new TypstWorkerClient();
    const p = client.compile('= 느린 문서');
    const pAssert = expect(p).rejects.toThrow('COMPILE_TIMEOUT');
    await vi.advanceTimersByTimeAsync(WATCHDOG_MS);
    await pAssert;
    expect(FakeWorker.instances[0].terminated).toBe(true);

    // 다음 컴파일은 새 워커로 자동 재기동된다
    const p2 = client.compile('= 다음');
    expect(FakeWorker.instances).toHaveLength(2);
    const w2 = FakeWorker.instances[1];
    expect(w2.posted[0].jobId).toBe(2);
    const pdf = new Uint8Array([1]);
    w2.emit({ jobId: 2, ok: true, pdf, elapsedMs: 1 });
    await expect(p2).resolves.toEqual({ pdf, elapsedMs: 1 });
  });

  it('30회 컴파일 성공 후 다음 호출에서 워커를 리사이클한다 (#294)', async () => {
    const client = new TypstWorkerClient();
    for (let i = 0; i < MAX_COMPILES_BEFORE_RECYCLE; i++) {
      const p = client.compile(`v${i}`);
      const w = FakeWorker.instances[0];
      const msg = w.posted[w.posted.length - 1];
      w.emit({ jobId: msg.jobId, ok: true, pdf: new Uint8Array([i]), elapsedMs: 1 });
      await p;
    }
    expect(FakeWorker.instances).toHaveLength(1);
    expect(FakeWorker.instances[0].terminated).toBe(false);

    const pNext = client.compile('31번째');
    expect(FakeWorker.instances).toHaveLength(2);
    expect(FakeWorker.instances[0].terminated).toBe(true);

    const w2 = FakeWorker.instances[1];
    const msg2 = w2.posted[0];
    const pdf = new Uint8Array([9]);
    w2.emit({ jobId: msg2.jobId, ok: true, pdf, elapsedMs: 1 });
    await expect(pNext).resolves.toEqual({ pdf, elapsedMs: 1 });
  });

  it('F10. 워커 error 이벤트(wasm·폰트 로드 실패)는 8초를 기다리지 않고 즉시 ASSET_LOAD_FAILED로 거절한다', async () => {
    const client = new TypstWorkerClient();
    const p = client.compile('= 제목');
    const w = FakeWorker.instances[0];
    const pAssert = expect(p).rejects.toThrow('ASSET_LOAD_FAILED');
    w.emitError();
    await pAssert;
    expect(w.terminated).toBe(true);

    // 깨진 워커는 폐기되고 다음 컴파일은 새 워커에서 시작한다
    const p2 = client.compile('= 다음');
    expect(FakeWorker.instances).toHaveLength(2);
    const w2 = FakeWorker.instances[1];
    expect(w2.posted[0].jobId).toBe(2);
    const pdf = new Uint8Array([5]);
    w2.emit({ jobId: 2, ok: true, pdf, elapsedMs: 1 });
    await expect(p2).resolves.toEqual({ pdf, elapsedMs: 1 });
  });

  it('F10·P3. reset()은 대기 중 컴파일을 WORKER_RESET으로 즉시 거절하고 이전 타이머가 새 워커를 종료하지 않는다', async () => {
    const client = new TypstWorkerClient();
    const p1 = client.compile('= 이전 작업');
    const w1 = FakeWorker.instances[0];
    const p1Assert = expect(p1).rejects.toThrow('WORKER_RESET');
    await vi.advanceTimersByTimeAsync(4_000);

    // 워커 교체(reset) 시 P3: 8초 watchdog을 기다리지 않고 진행 중 Promise를 즉시 WORKER_RESET으로 거절
    client.reset();
    await p1Assert;
    expect(w1.terminated).toBe(true);

    const p2 = client.compile('= 새 작업');
    expect(FakeWorker.instances).toHaveLength(2);
    const w2 = FakeWorker.instances[1];
    expect(w2.posted[0].jobId).toBe(2);

    // 이전 작업 타이머(총 8,000 ms)가 정리되어 만료 시점에도 새 워커를 죽이지 않아야 한다
    await vi.advanceTimersByTimeAsync(4_000);
    expect(w2.terminated).toBe(false);

    const pdf = new Uint8Array([7]);
    w2.emit({ jobId: 2, ok: true, pdf, elapsedMs: 5 });
    await expect(p2).resolves.toEqual({ pdf, elapsedMs: 5 });
  });
});
