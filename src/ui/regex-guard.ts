// 0144: 찾기 정규식 ReDoS 방어(1055 §4-1 ①). 식 길이 상한 + 중첩 수량자 휴리스틱(동기, 실행 전 거부).
// 사용자 식은 실행하지 않고 문자열만 훑는다. 무료 100% · 게이트 없음.
export const MAX_REGEX_SOURCE = 200;

export type RegexSafety = { ok: true } | { ok: false; reason: 'too-long' | 'nested-quantifier' };

/** (…+)+ · (…*)* · (…+){2,} 꼴처럼 반복 안에 반복이 든 식을 찾는다. 역참조·클래스 안 기호는 건너뛴다. */
export function checkRegexSafety(src: string): RegexSafety {
  if (src.length > MAX_REGEX_SOURCE) return { ok: false, reason: 'too-long' };
  // 그룹마다 "안쪽에 무제한 수량자가 있는가"를 쌓는다.
  const stack: boolean[] = [];
  let innerUnbounded = false; // 방금 닫힌 그룹의 안쪽 상태
  let lastWasGroupClose = false;
  let inClass = false;
  const quantAt = (i: number): { len: number; unbounded: boolean; repeats: boolean } | null => {
    const c = src[i];
    if (c === '+' || c === '*') return { len: 1, unbounded: true, repeats: true };
    if (c === '?') return { len: 1, unbounded: false, repeats: false };
    if (c === '{') {
      const m = /^\{(\d+)(,(\d*))?\}/.exec(src.slice(i));
      if (!m) return null;
      const lo = Number(m[1]);
      const unbounded = m[2] !== undefined && m[3] === '';
      const hi = m[2] === undefined ? lo : unbounded ? Infinity : Number(m[3]);
      return { len: m[0].length, unbounded, repeats: hi > 1 };
    }
    return null;
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') {
      i++;
      lastWasGroupClose = false;
      continue;
    }
    if (inClass) {
      if (c === ']') inClass = false;
      continue;
    }
    if (c === '[') {
      inClass = true;
      lastWasGroupClose = false;
      continue;
    }
    if (c === '(') {
      stack.push(false);
      lastWasGroupClose = false;
      continue;
    }
    if (c === ')') {
      innerUnbounded = stack.pop() ?? false;
      lastWasGroupClose = true;
      // 바깥 그룹에도 안쪽 무제한 수량자를 물려준다.
      if (innerUnbounded && stack.length > 0) stack[stack.length - 1] = true;
      continue;
    }
    const q = quantAt(i);
    if (q) {
      if (lastWasGroupClose && innerUnbounded && q.repeats) return { ok: false, reason: 'nested-quantifier' };
      if (q.unbounded && stack.length > 0) stack[stack.length - 1] = true;
      i += q.len - 1;
      if (src[i + 1] === '?') i++; // 게으른 수량자
      lastWasGroupClose = false;
      continue;
    }
    lastWasGroupClose = false;
  }
  return { ok: true };
}

/** 마지막 호출만 ms 뒤 실행. flush()는 기다리는 호출을 즉시 실행. */
export function debounce(fn: () => void, ms: number): { call(): void; flush(): void; cancel(): void } {
  let t: ReturnType<typeof setTimeout> | null = null;
  return {
    call() {
      if (t !== null) clearTimeout(t);
      t = setTimeout(() => {
        t = null;
        fn();
      }, ms);
    },
    flush() {
      if (t === null) return;
      clearTimeout(t);
      t = null;
      fn();
    },
    cancel() {
      if (t !== null) clearTimeout(t);
      t = null;
    },
  };
}

export const WATCHDOG_MS = 1200;

export interface ProbeWorker {
  postMessage(msg: unknown): void;
  terminate(): void;
  onmessage: ((ev: { data: unknown }) => void) | null;
}

export type ProbeResult = 'ok' | 'timeout' | 'error';

/**
 * 정규식 검색을 워커에서 먼저 돌려 본다. WATCHDOG_MS 안에 끝나지 않으면 워커를 terminate()하고 'timeout'.
 * 워커는 다음 호출 때 새로 만든다. 늦게 온 이전 응답은 버린다.
 */
export function createRegexProbe(makeWorker: () => ProbeWorker, timeoutMs = WATCHDOG_MS) {
  let w: ProbeWorker | null = null;
  let seq = 0;
  let pending: { id: number; resolve: (r: ProbeResult) => void; timer: ReturnType<typeof setTimeout> } | null = null;
  const settle = (r: ProbeResult): void => {
    if (!pending) return;
    clearTimeout(pending.timer);
    const p = pending;
    pending = null;
    p.resolve(r);
  };
  return {
    run(text: string, query: string, opts: { caseSensitive?: boolean; scope?: { start: number; end: number } | null }): Promise<ProbeResult> {
      settle('error'); // 앞선 탐색은 버린다
      if (!w) {
        try {
          w = makeWorker();
        } catch {
          return Promise.resolve('error');
        }
        w.onmessage = (ev) => {
          const d = ev.data as { id?: number; ok?: boolean } | null;
          if (!pending || !d || d.id !== pending.id) return;
          settle(d.ok ? 'ok' : 'error');
        };
      }
      const id = ++seq;
      return new Promise<ProbeResult>((resolve) => {
        const timer = setTimeout(() => {
          w?.terminate();
          w = null;
          settle('timeout');
        }, timeoutMs);
        pending = { id, resolve, timer };
        w!.postMessage({ id, text, query, caseSensitive: !!opts.caseSensitive, scope: opts.scope ?? null });
      });
    },
    dispose(): void {
      settle('error');
      w?.terminate();
      w = null;
    },
  };
}
