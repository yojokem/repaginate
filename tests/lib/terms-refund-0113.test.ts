// 0113 (961-피클 §2 · §6-1, 운영자 dec_refund = A): 휴무 중에도 2~3영업일마다 환불 처리(3영업일 이내 환급). 2/5 일괄 처리 문구로 되돌아가지 않게 막는다.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const terms = readFileSync(new URL('../../public/terms.html', import.meta.url), 'utf8');

describe('0113 terms refund during break = plan A', () => {
  it('KR/EN state 2~3 business-day handling, no Feb 5 batch', () => {
    expect(terms).toContain('2~3영업일마다 처리');
    expect(terms).toContain('3영업일 이내');
    expect(terms).toContain('every 2 to 3 business days');
    expect(terms).not.toMatch(/2\/5 일괄|on Feb 5/);
    // 0115 (966-Muse §5 · 968-피클 §6-1): 답변 48시간과 환급 3영업일을 나눠 쓴다.
    expect(terms.replace(/<[^>]+>/g, '')).toContain('48시간 이내에 답변');
  });
  it('keeps 907 wording and has no em or en dash', () => {
    expect(terms).toContain('미화 29달러(USD $29)');
    expect(terms).toContain('14일 이내 이유 없이');
    expect(terms).toContain('USD $29');
    expect(terms).not.toMatch(/[\u2013\u2014]/);
  });
});
