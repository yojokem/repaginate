import { describe, expect, it } from 'vitest';
import { CJK_FONTS, fetchVerifiedFont, needsCjk } from '../../src/lib/cjk-fonts';

const fonts = [{ url: '/fonts/a.otf', sha256: '0'.repeat(64) }];
// sha256("abc")
const ABC = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const serve = (body: string, ok = true) => (async () => new Response(body, { status: ok ? 200 : 404 })) as unknown as typeof fetch;

describe('1316 CJK 글꼴 지연 로드', () => {
  it('가나·한자·전각이 있을 때만 필요하다', () => {
    for (const s of ['ひらがな', 'カタカナ', '漢字', '々', 'ＡＢＣ']) expect(needsCjk(s, fonts)).toBe(true);
    for (const s of ['한글 ABC 123', '「괄호」。（）～', '☐ ① →', '']) expect(needsCjk(s, fonts)).toBe(false);
  });

  it('고정 전에는 목록이 비어 아무것도 바뀌지 않는다', () => {
    expect(CJK_FONTS).toHaveLength(0);
    expect(needsCjk('漢字')).toBe(false);
  });

  it('해시가 맞을 때만 돌려준다', async () => {
    expect(await fetchVerifiedFont({ url: '/fonts/a.otf', sha256: ABC }, serve('abc'))).toHaveLength(3);
    expect(await fetchVerifiedFont({ url: '/fonts/a.otf', sha256: ABC }, serve('abd'))).toBeNull();
    expect(await fetchVerifiedFont({ url: '/fonts/a.otf', sha256: ABC }, serve('abc', false))).toBeNull();
  });

  it('다른 출처나 /fonts/ 밖은 요청하지 않는다', async () => {
    let calls = 0;
    const spy = (async () => { calls++; return new Response('abc'); }) as unknown as typeof fetch;
    for (const url of ['https://example.com/a.otf', '//example.com/a.otf', '/fonts/../a.otf', '/assets/a.otf']) {
      expect(await fetchVerifiedFont({ url, sha256: ABC }, spy)).toBeNull();
    }
    expect(calls).toBe(0);
  });
});
