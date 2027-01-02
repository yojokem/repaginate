import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { LANDING_COPY_V1_1 } from '../../src/ui/landing';

// 0170(가칭) 1168 §4 랜딩 P0: 한글 단어 찢김 0 · 제목 산세리프 통일 · A4 문서 붙여 쓰기 · CTA 아래 중복 문구 정리
const css = readFileSync(new URL('../../src/ui/styles.css', import.meta.url), 'utf8');
const block = (sel: string) => {
  const i = css.indexOf(`${sel} {`);
  expect(i).toBeGreaterThan(-1);
  return css.slice(i, css.indexOf('}', i));
};

describe('0170 랜딩 P0 타이포', () => {
  it('랜딩 전체 keep-all + 긴 단어 넘침 방지', () => {
    const b = block('.rp-landing');
    expect(b).toContain('word-break: keep-all;');
    expect(b).toContain('overflow-wrap: break-word;');
  });
  it('제목·소제목 명조 지정 제거(본문 산세리프 상속)', () => {
    expect(block('.rp-landing-hero h1')).not.toMatch(/font-family/);
    expect(block('.rp-landing-section h2')).not.toMatch(/font-family/);
    expect(css).not.toMatch(/Myungjo|Noto Serif KR/);
  });
  it('히어로 제목 균형 줄바꿈 + "A4 문서가" 사이 줄바꿈 금지', () => {
    expect(block('.rp-landing-hero h1')).toContain('text-wrap: balance;');
    expect(LANDING_COPY_V1_1.ko.heroTitle).toContain('A4\u00A0문서가');
  });
  it('CTA 아래 두 줄이 "가입/로그인 없이"를 반복하지 않는다', () => {
    expect(LANDING_COPY_V1_1.ko.ctaNote).toContain('가입 없이');
    expect(LANDING_COPY_V1_1.ko.trustLine).not.toMatch(/로그인 없이|가입 없이/);
    expect(LANDING_COPY_V1_1.ko.trustLine).toContain('서버로 보내지 않습니다');
  });
});
