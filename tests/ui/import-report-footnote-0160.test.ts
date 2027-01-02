import { describe, expect, it } from 'vitest';
import { countMarkdown } from '../../src/ui/import-report';

describe('0160 OBS-1114-1 인라인 각주 계수', () => {
  it('.docx가 넣는 인라인 ^[...] 각주를 센다', () => {
    expect(countMarkdown('본문^[첫 각주] 그리고^[둘째 각주].').footnotes).toBe(2);
  });
  it('참조형 [^x]: 정의와 인라인을 함께 세고, 본문 참조 [^x]는 세지 않는다', () => {
    const md = ['본문[^a] 문장^[인라인].', '', '[^a]: 정의'].join('\n');
    expect(countMarkdown(md).footnotes).toBe(2);
  });
  it('코드 블록·인라인 코드 안의 ^[...]와 그림 ![...]는 세지 않는다', () => {
    const md = ['```', 'x^[코드]', '```', '`y^[인라인코드]` ![그림](a.png)'].join('\n');
    expect(countMarkdown(md).footnotes).toBe(0);
  });
});
