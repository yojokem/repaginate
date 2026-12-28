import { describe, it, expect } from 'vitest';
import { extractOutline, outlineToHtml, escapeHtml } from '../../src/core/outline';

describe('extractOutline', () => {
  it('ATX 제목 1~6 추출, 닫는 # 제거', () => {
    const r = extractOutline('# 제목 #\n본문\n## 소제목\n###### 깊은');
    expect(r.map((x) => [x.level, x.text])).toEqual([[1, '제목'], [2, '소제목'], [6, '깊은']]);
    expect(r[1].line).toBe(2);
  });
  it('코드 펜스(``` / ~~~) 안 # 은 무시, 짝 안 맞는 펜스는 닫지 않음', () => {
    const md = '~~~\n# 아님\n```\n# 아님2\n~~~\n# 맞음\n````\n```\n# 아님3\n````\n## 끝';
    expect(extractOutline(md).map((x) => x.text)).toEqual(['맞음', '끝']);
  });
  it('#해시태그·빈 제목은 제목 아님', () => {
    expect(extractOutline('#태그\n#\n#  \n# 진짜')).toHaveLength(1);
  });
  it('인라인 마크업 제거 + 중복 slug 유일화', () => {
    const r = extractOutline('# **굵게** [링크](http://x) `코드`\n# 굵게 링크 코드\n# 굵게 링크 코드');
    expect(r[0].text).toBe('굵게 링크 코드');
    expect(r.map((x) => x.id)).toEqual(['굵게-링크-코드', '굵게-링크-코드-1', '굵게-링크-코드-2']);
  });
  it('maxLevel 제한, CRLF 허용', () => {
    expect(extractOutline('# a\r\n## b\r\n### c', 2).map((x) => x.text)).toEqual(['a', 'b']);
  });
});

describe('outlineToHtml', () => {
  it('XSS 5종 이스케이프, 태그 주입 0', () => {
    expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
    const html = outlineToHtml(extractOutline('# a `<img src=x onerror=1>` "q" \'s\''));
    expect(html).not.toMatch(/<img/i);
    expect(html).toContain('&lt;img');
  });
  it('중첩 구조가 균형', () => {
    const html = outlineToHtml(extractOutline('## A\n### A1\n#### A1a\n## B'));
    const open = (html.match(/<ul>/g) ?? []).length;
    const close = (html.match(/<\/ul>/g) ?? []).length;
    expect(open).toBe(close);
    expect((html.match(/<li>/g) ?? []).length).toBe((html.match(/<\/li>/g) ?? []).length);
    expect(html.startsWith('<ul><li>')).toBe(true);
  });
  it('빈 목록은 빈 문자열', () => {
    expect(outlineToHtml([])).toBe('');
  });
});
