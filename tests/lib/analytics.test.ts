import { describe, it, expect } from 'vitest';
import { buildSafePayload, toByteBucket, toMsBucket, trackEvent } from '../../src/lib/analytics';

describe('Zero-PII analytics (#307)', () => {
  it('1. 허용 키 외 임의 PII 필드를 완전히 제거한다', () => {
    const dirty = { preset: '2col', byteBucket: '<4k', text: '비밀 원문', email: 'a@b.c' } as never;
    expect(buildSafePayload('pdf_export_done', dirty)).toEqual({
      ev: 'pdf_export_done',
      preset: '2col',
      byteBucket: '<4k',
    });
  });

  it('2. 바이트·소요시간을 익명 구간으로 양자화한다', () => {
    expect(toByteBucket(1024)).toBe('<4k');
    expect(toByteBucket(8192)).toBe('4k-16k');
    expect(toByteBucket(50000)).toBe('16k-64k');
    expect(toMsBucket(120)).toBe('<300');
    expect(toMsBucket(650)).toBe('300-1000');
    expect(toMsBucket(1800)).toBe('>1000');
  });

  it('3. 엔드포인트 미설정 시 네트워크 호출 없이 false를 반환한다', () => {
    expect(trackEvent('page_view', undefined, '')).toBe(false);
  });

  it('4. sendBeacon 부재 환경에서도 예외를 던지지 않는다', () => {
    expect(() => trackEvent('pdf_export_done', { preset: 'outline' }, 'https://example.invalid/e')).not.toThrow();
  });

  it('5. sendBeacon Blob은 CORS 안전한 text/plain;charset=UTF-8이며 화이트리스트 페이로드만 보낸다 (R3)', async () => {
    const calls: Array<{ url: string; body: Blob }> = [];
    const orig = navigator.sendBeacon;
    Object.defineProperty(navigator, 'sendBeacon', {
      value: (url: string, body: Blob) => {
        calls.push({ url, body });
        return true;
      },
      configurable: true,
      writable: true,
    });
    try {
      const ok = trackEvent('pdf_export_done', { preset: '2col', byteBucket: '4k-16k' }, '/e');
      expect(ok).toBe(true);
      expect(calls).toHaveLength(1);
      expect(calls[0].url).toBe('/e');
      // Blob.type getter는 ASCII 소문자로 정규화한다(생성 시 'text/plain;charset=UTF-8' 지정).
      expect(calls[0].body.type).toBe('text/plain;charset=utf-8');
      expect(JSON.parse(await calls[0].body.text())).toEqual({
        ev: 'pdf_export_done',
        preset: '2col',
        byteBucket: '4k-16k',
      });
    } finally {
      if (orig) {
        Object.defineProperty(navigator, 'sendBeacon', { value: orig, configurable: true, writable: true });
      } else {
        delete (navigator as { sendBeacon?: unknown }).sendBeacon;
      }
    }
  });
});
