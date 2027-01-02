import { describe, expect, it } from 'vitest';
import { normalizeSourceChannel, SOURCE_CHANNELS } from '../../src/lib/analytics';
import { MAX_HANDOFF_FRAGMENT_CHARS, parseHandoffFragment, stripHandoffFromUrl } from '../../src/lib/handoff';
import { onRequestPost } from '../../functions/e';

function enc(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('322 §2 — #t= 핸드오프 수신부', () => {
  it('base64url UTF-8 원문을 해독한다 (# 유무 무관, 다른 키 무시)', () => {
    const text = '# 회의록\n- 노션 ✓ 항목';
    expect(parseHandoffFragment(`#t=${enc(text)}`)).toEqual({ text, truncated: false });
    expect(parseHandoffFragment(`x=1&t=${enc(text)}`)).toEqual({ text, truncated: false });
  });

  it('없음·빈값·손상·잘못된 UTF-8·과대 fragment는 null', () => {
    expect(parseHandoffFragment('').text).toBeNull();
    expect(parseHandoffFragment('#x=1').text).toBeNull();
    expect(parseHandoffFragment('#t=').text).toBeNull();
    expect(parseHandoffFragment('#t=ab+c/').text).toBeNull();
    expect(parseHandoffFragment('#t=_w').text).toBeNull(); // 0xFF 단독 → fatal UTF-8
    expect(parseHandoffFragment(`#t=${'A'.repeat(MAX_HANDOFF_FRAGMENT_CHARS)}`).text).toBeNull();
  });

  it('64 KiB 초과 원문은 UTF-8 경계에서 잘라 truncated=true', () => {
    const text = '가'.repeat(22_000); // 66,000 B
    const r = parseHandoffFragment(`#t=${enc(text)}`);
    expect(r.truncated).toBe(true);
    expect(new TextEncoder().encode(r.text ?? '').byteLength).toBeLessThanOrEqual(65_536);
    expect(r.text).toBe('가'.repeat(21_845));
  });

  it('stripHandoffFromUrl은 fragment만 지우고 쿼리는 보존한다', () => {
    expect(stripHandoffFromUrl(`https://repaginate.app/app?src=ext#t=${enc('a')}`)).toBe('/app?src=ext');
    expect(stripHandoffFromUrl('https://repaginate.app/app?src=ext#top')).toBeNull();
    expect(stripHandoffFromUrl('not a url')).toBeNull();
  });
});

describe('322 §2 — src 화이트리스트 ext·obsidian', () => {
  it('클라이언트 정규화', () => {
    expect(SOURCE_CHANNELS).toContain('ext');
    expect(SOURCE_CHANNELS).toContain('obsidian');
    expect(normalizeSourceChannel('EXT')).toBe('ext');
    expect(normalizeSourceChannel('obsidian')).toBe('obsidian');
    expect(normalizeSourceChannel('ext2')).toBe('other');
  });

  it('/e 함수도 같은 7종을 그대로 기록한다', async () => {
    for (const src of ['ext', 'obsidian', 'vscode']) {
      const points: string[][] = [];
      const env = { FUNNEL_AE: { writeDataPoint: (p: { blobs?: string[] }) => points.push(p.blobs ?? []) } };
      const request = new Request('https://repaginate.app/e', { method: 'POST', headers: { Origin: 'https://repaginate.app' }, body: JSON.stringify({ ev: 'page_view', src }) });
      const res = await onRequestPost({ request, env });
      expect(res.status).toBe(204);
      expect(points[0][4]).toBe(src === 'vscode' ? 'other' : src);
    }
  });
});
