import { describe, expect, it } from 'vitest';
import { MAX_HANDOFF_FRAGMENT_CHARS, parseHandoffFragment, scrubHandoffHref, stripHandoffFromUrl } from '../../src/lib/handoff';
import { copyShareableUrl } from '../../src/lib/mobile-env';
import { stripCheckoutIdFromUrl } from '../../src/lib/prefill';

const T = 'IyDtmozsnZjroZ0'; // base64url('# 회의록')

describe('MED-379-1 · LOW-379-1 — app.ts 연결 조건', () => {
  it('② copyShareableUrl은 #t= 원문을 복사하지 않는다(쿼리 보존)', async () => {
    let copied = '';
    const ok = await copyShareableUrl(`https://repaginate.app/?src=ext#t=${T}`, { writeText: async (t) => void (copied = t) });
    expect(ok).toBe(true);
    expect(copied).toBe('https://repaginate.app/?src=ext');
    expect(copied).not.toContain('t=');
  });

  it('② checkout_id와 #t=가 함께 와도 둘 다 지운다', async () => {
    let copied = '';
    await copyShareableUrl(`https://repaginate.app/?checkout_id=chk_1&src=ext#t=${T}`, { writeText: async (t) => void (copied = t) });
    expect(copied).toBe('https://repaginate.app/?src=ext');
  });

  it('① 순서: checkout_id 제거 → 재조회한 href로 #t= 제거', () => {
    const href = `https://repaginate.app/?checkout_id=chk_1&src=ext#t=${T}`;
    const afterCheckout = `https://repaginate.app${stripCheckoutIdFromUrl(href)}`;
    expect(afterCheckout).toContain('#t=');
    expect(stripHandoffFromUrl(afterCheckout)).toBe('/?src=ext');
  });

  it('#t= 없으면 그대로', () => {
    expect(scrubHandoffHref('https://repaginate.app/?src=ext#top')).toBe('https://repaginate.app/?src=ext#top');
  });

  it('LOW-379-1: 과대 fragment는 해독 없이 tooLarge 신호, t= 없으면 신호 없음', () => {
    const big = parseHandoffFragment(`#t=${'A'.repeat(MAX_HANDOFF_FRAGMENT_CHARS)}`);
    expect(big.text).toBeNull();
    expect(big.tooLarge).toBe(true);
    const other = parseHandoffFragment(`#x=${'A'.repeat(MAX_HANDOFF_FRAGMENT_CHARS)}`);
    expect(other.tooLarge).toBeUndefined();
  });

  it('LOW-386-1: t= 가 9번째 이후 키여도 tooLarge 신호(strip 기준과 일치)', () => {
    const pre = Array.from({ length: 10 }, (_, i) => `k${i}=1`).join('&');
    const hash = `#${pre}&t=${'A'.repeat(MAX_HANDOFF_FRAGMENT_CHARS)}`;
    expect(parseHandoffFragment(hash).tooLarge).toBe(true);
    expect(stripHandoffFromUrl(`https://repaginate.app/?src=ext${hash}`)).toBe('/?src=ext');
    expect(parseHandoffFragment(`#${pre}&xt=${'A'.repeat(MAX_HANDOFF_FRAGMENT_CHARS)}`).tooLarge).toBeUndefined();
  });
});
