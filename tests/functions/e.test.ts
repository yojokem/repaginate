import { describe, it, expect, vi } from 'vitest';
import { onRequestPost } from '../../functions/e';

function makeReq(body: string): Request {
  return new Request('https://repaginate.pages.dev/e', {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8', Origin: 'https://repaginate.app' },
    body,
  });
}

// 17-2 #327: 케이스별 중복 선언을 없애는 공용 목(Mock) 헬퍼 — functions/e.ts의 실제 Env 바인딩 키(FUNNEL_AE)와 1:1 일치.
const makeEnv = () => {
  const writeDataPoint = vi.fn();
  return { writeDataPoint, env: { FUNNEL_AE: { writeDataPoint } } };
};

describe('POST /e (Cloudflare Pages Function Zero-PII Funnel)', () => {
  it('1. 허용 이벤트 + 화이트리스트 4속성(src 포함) → 204 & writeDataPoint 기록', async () => {
    const { writeDataPoint, env } = makeEnv();
    const res = await onRequestPost({
      request: makeReq(
        JSON.stringify({ ev: 'pdf_export_done', preset: '2col', byteBucket: '<4k', msBucket: '<300', src: 'reels' }),
      ),
      env,
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(writeDataPoint).toHaveBeenCalledWith({
      blobs: ['pdf_export_done', '2col', '<4k', '<300', 'reels'],
      indexes: ['pdf_export_done'],
    });
  });

  it('2. 미등록 이벤트명 → 204 반환 & writeDataPoint 0회 폐기', async () => {
    const { writeDataPoint, env } = makeEnv();
    const res = await onRequestPost({
      request: makeReq(JSON.stringify({ ev: 'unknown_event', preset: '2col' })),
      env,
    });
    expect(res.status).toBe(204);
    expect(writeDataPoint).not.toHaveBeenCalled();
  });

  it('3. PII/원문 필드 주입 시 완전 무시(화이트리스트 외 기록 0 · 임의 src는 other로 정규화)', async () => {
    const { writeDataPoint, env } = makeEnv();
    const res = await onRequestPost({
      request: makeReq(JSON.stringify({ ev: 'paste_input', text: '민감 원문', email: 'a@b.c', src: 'a@b.c' })),
      env,
    });
    expect(res.status).toBe(204);
    expect(writeDataPoint).toHaveBeenCalledWith({
      blobs: ['paste_input', '', '', '', 'other'],
      indexes: ['paste_input'],
    });
  });

  it('4. 256 B 초과 대용량 본문 → DoS 방어 즉시 204 폐기', async () => {
    const { writeDataPoint, env } = makeEnv();
    const huge = JSON.stringify({ ev: 'page_view', pad: 'x'.repeat(300) });
    const res = await onRequestPost({ request: makeReq(huge), env });
    expect(res.status).toBe(204);
    expect(writeDataPoint).not.toHaveBeenCalled();
  });

  it('5. 깨진 JSON → 예외 없이 204 무음 처리', async () => {
    const { writeDataPoint, env } = makeEnv();
    const res = await onRequestPost({ request: makeReq('{broken'), env });
    expect(res.status).toBe(204);
    expect(writeDataPoint).not.toHaveBeenCalled();
  });

  it('6. FUNNEL_AE 바인딩 미설정 환경에서도 204 정상 응답', async () => {
    const res = await onRequestPost({ request: makeReq(JSON.stringify({ ev: 'page_view' })), env: {} });
    expect(res.status).toBe(204);
  });
});
