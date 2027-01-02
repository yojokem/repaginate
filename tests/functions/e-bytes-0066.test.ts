import { describe, it, expect, vi } from 'vitest';
import { onRequestPost } from '../../functions/e';

// 0066: 0063(LOW-678-2) 본문 256 B 상한 회귀 고정. 길이 판정은 UTF-16 문자 수가 아니라 UTF-8 바이트.
const HEAD = '{"ev":"page_view","x":"';
const TAIL = '"}';

async function post(body: string) {
  const writeDataPoint = vi.fn();
  const res = await onRequestPost({
    request: new Request('https://repaginate.pages.dev/e', { method: 'POST', headers: { Origin: 'https://repaginate.app' }, body }),
    env: { FUNNEL_AE: { writeDataPoint } },
  });
  return { status: res.status, writes: writeDataPoint.mock.calls.length };
}

const bytes = (s: string) => new TextEncoder().encode(s).byteLength;
const ascii = (total: number) => HEAD + 'a'.repeat(total - HEAD.length - TAIL.length) + TAIL;

describe('POST /e 본문 바이트 상한 (0063 회귀 고정)', () => {
  it('ASCII 256 B 는 기록 1건', async () => {
    const body = ascii(256);
    expect(bytes(body)).toBe(256);
    expect(await post(body)).toEqual({ status: 204, writes: 1 });
  });

  it('ASCII 257 B 는 204 로 조용히 버린다', async () => {
    const body = ascii(257);
    expect(bytes(body)).toBe(257);
    expect(await post(body)).toEqual({ status: 204, writes: 0 });
  });

  it('문자 수는 256 이하여도 UTF-8 256 B 를 넘는 한글 본문은 버린다', async () => {
    const body = HEAD + '가'.repeat(100) + TAIL;
    expect(body.length).toBeLessThanOrEqual(256);
    expect(bytes(body)).toBeGreaterThan(256);
    expect(await post(body)).toEqual({ status: 204, writes: 0 });
  });

  it('빈 본문은 버린다', async () => {
    expect(await post('')).toEqual({ status: 204, writes: 0 });
  });
});
