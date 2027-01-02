import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { OPS_COPY, proStatusText } from '../../src/ops/ops-page';

// 0183 (1224-클로드B LOW-1224-1·1224-2): /ops 끝 슬래시 헤더 + Pro 줄에 베타 개방 반영.
describe('0183 /ops 후속', () => {
  it('1. 베타 개방 중이고 판매가 꺼져 있으면 베타 문구', () => {
    expect(proStatusText(false, true)).toBe(OPS_COPY.proBeta);
    expect(OPS_COPY.proBeta).toContain('베타');
  });
  it('2. 판매가 켜지면 베타 여부와 무관하게 켜짐 · 둘 다 꺼지면 기존 꺼짐 문구', () => {
    expect(proStatusText(true, true)).toBe(OPS_COPY.proOn);
    expect(proStatusText(false, false)).toBe(OPS_COPY.proOff);
  });
  it('3. 화면은 단일 핀 BETA_PRO_OPEN을 읽기만 한다(대입 0)', () => {
    const src = readFileSync('src/ops/ops-page.ts', 'utf8');
    expect(src).toMatch(/deps\.betaOpen \?\? BETA_PRO_OPEN/);
    expect(src).not.toMatch(/BETA_PRO_OPEN\s*=(?!=)/);
    expect(src).toMatch(/proStatusText\(proEnabled, betaOpen\)/);
  });
  it('4. _headers: /ops/ 도 noindex + no-store · 2,000자 이내(#474)', () => {
    const h = readFileSync('public/_headers', 'utf8');
    expect(h).toMatch(/^\/ops\/\n\s+X-Robots-Tag: noindex, nofollow\n\s+Cache-Control: no-store$/m);
    expect(h.length).toBeLessThanOrEqual(2000);
  });
});
