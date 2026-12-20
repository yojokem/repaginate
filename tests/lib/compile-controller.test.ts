import { describe, it, expect, vi, afterEach } from 'vitest';
import { CompileController, type CompilerStatus } from '../../src/lib/compile-controller';

afterEach(() => {
  vi.useRealTimers();
});

describe('CompileController (#290)', () => {
  it('250ms 디바운스 후 최신 요청 1건만 컴파일한다 (Latest-Wins)', async () => {
    vi.useFakeTimers();
    const pending = new Map<string, (out: string) => void>();
    const results: string[] = [];
    const statuses: CompilerStatus[] = [];

    const ctrl = new CompileController<string>(
      (src) => new Promise<string>((resolve) => pending.set(src, resolve)),
      (out) => results.push(out),
      (st) => statuses.push(st),
    );

    for (let i = 1; i <= 10; i++) {
      ctrl.schedule(`v${i}`);
      await vi.advanceTimersByTimeAsync(100); // 100ms 간격 10회 연속 입력
    }
    expect(pending.size).toBe(0); // 아직 디바운스 대기 중

    await vi.advanceTimersByTimeAsync(250);
    expect([...pending.keys()]).toEqual(['v10']);

    pending.get('v10')!('out-v10');
    await vi.advanceTimersByTimeAsync(0);
    expect(results).toEqual(['out-v10']);
    expect(statuses).toContain('compiling');
    expect(statuses[statuses.length - 1]).toBe('ready');
  });

  it('늦게 도착한 이전 요청의 결과는 버려 미리보기 역전을 막는다', async () => {
    vi.useFakeTimers();
    const pending = new Map<string, (out: string) => void>();
    const results: string[] = [];

    const ctrl = new CompileController<string>(
      (src) => new Promise<string>((resolve) => pending.set(src, resolve)),
      (out) => results.push(out),
      () => {},
    );

    ctrl.schedule('v1');
    await vi.advanceTimersByTimeAsync(250); // v1 컴파일 시작
    expect(pending.has('v1')).toBe(true);

    ctrl.schedule('v2');
    await vi.advanceTimersByTimeAsync(250); // v2 컴파일 시작
    expect(pending.has('v2')).toBe(true);

    pending.get('v2')!('out-v2');
    await vi.advanceTimersByTimeAsync(0);
    pending.get('v1')!('out-v1'); // 구버전 응답이 늦게 도착
    await vi.advanceTimersByTimeAsync(0);

    expect(results).toEqual(['out-v2']);
  });

  it('빈 입력은 컴파일하지 않고 ready 로 돌아간다', async () => {
    vi.useFakeTimers();
    const runCompile = vi.fn(async (s: string) => s);
    const statuses: CompilerStatus[] = [];

    const ctrl = new CompileController<string>(runCompile, () => {}, (st) => statuses.push(st));
    ctrl.schedule('   ');
    await vi.advanceTimersByTimeAsync(250);

    expect(runCompile).not.toHaveBeenCalled();
    expect(statuses).toEqual(['ready']);
  });

  it('컴파일 실패는 error 상태와 메시지로 전달한다', async () => {
    vi.useFakeTimers();
    const statuses: Array<[CompilerStatus, string | undefined]> = [];

    const ctrl = new CompileController<string>(
      async () => {
        throw new Error('조판 오류');
      },
      () => {},
      (st, err) => statuses.push([st, err]),
    );
    ctrl.schedule('= 제목');
    await vi.advanceTimersByTimeAsync(250);

    expect(statuses[statuses.length - 1]).toEqual(['error', '조판 오류']);
  });

  it('dispose() 는 대기 중 타이머를 무효화한다', async () => {
    vi.useFakeTimers();
    const runCompile = vi.fn(async (s: string) => s);
    const ctrl = new CompileController<string>(runCompile, () => {}, () => {});
    ctrl.schedule('v1');
    ctrl.dispose();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(runCompile).not.toHaveBeenCalled();
  });

  it('R2. dispose() 이후 진행 중 컴파일 결과는 무시되고, 다음 schedule()은 정상 동작한다 (기기 기록 지우기)', async () => {
    vi.useFakeTimers();
    const pending = new Map<string, (out: string) => void>();
    const results: string[] = [];

    const ctrl = new CompileController<string>(
      (src) => new Promise<string>((resolve) => pending.set(src, resolve)),
      (out) => results.push(out),
      () => {},
    );

    ctrl.schedule('old');
    await vi.advanceTimersByTimeAsync(250); // wipe 직전 컴파일 진행 중
    expect(pending.has('old')).toBe(true);

    ctrl.dispose(); // wipe: 진행 중 컴파일 콜백 무효화
    pending.get('old')!('out-old');
    await vi.advanceTimersByTimeAsync(0);
    expect(results).toEqual([]); // 지운 뒤 도착한 이전 세대 결과는 버림

    ctrl.schedule('new'); // wipe 후 새 입력은 다시 정상 컴파일
    await vi.advanceTimersByTimeAsync(250);
    pending.get('new')!('out-new');
    await vi.advanceTimersByTimeAsync(0);
    expect(results).toEqual(['out-new']);
  });
});
