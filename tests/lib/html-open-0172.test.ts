import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  HTML_FILE_EMPTY_MESSAGE,
  HTML_FILE_TOO_LARGE_MESSAGE,
  htmlFileToMarkdown,
  importLocalFile,
  isHtmlFileName,
} from '../../src/lib/rpage-io';

function fakeFile(name: string, text: string): File {
  const bytes = new TextEncoder().encode(text);
  return {
    name,
    size: bytes.length,
    text: async () => text,
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  } as unknown as File;
}

describe('0172 .html 파일 열기', () => {
  it('이름 판정: .html·.htm만 (대소문자 무관)', () => {
    expect(isHtmlFileName('a.html')).toBe(true);
    expect(isHtmlFileName('A.HTM')).toBe(true);
    expect(isHtmlFileName('a.xhtml.txt')).toBe(false);
    expect(isHtmlFileName('a.md')).toBe(false);
  });

  it('제목·목록·굵게를 마크다운으로, script·style은 버린다', async () => {
    const html =
      '<!doctype html><html><head><title>t</title><style>p{}</style><script>alert(1)</script></head>' +
      '<body><h1>회의록</h1><p><strong>결정</strong> 사항</p><ul><li>하나</li><li>둘</li></ul></body></html>';
    const out = await importLocalFile(fakeFile('memo.html', html));
    expect(out.markdown).toContain('# 회의록');
    expect(out.markdown).toContain('**결정**');
    expect(out.markdown).toMatch(/-\s+하나/);
    expect(out.markdown).not.toContain('alert');
    expect(out.markdown).not.toContain('p{}');
    expect(out.preset).toBeUndefined();
    expect(out.layout).toBeUndefined();
  });

  it('위험한 링크는 옮기지 않는다', () => {
    const md = htmlFileToMarkdown('<p><a href="javascript:alert(1)">x</a> <a href="https://e.com">y</a></p>');
    expect(md).not.toContain('javascript:');
  });

  it('본문이 없으면 안내, 512,000자 초과도 안내', () => {
    expect(() => htmlFileToMarkdown('<html><head><script>x</script></head><body></body></html>')).toThrow(HTML_FILE_EMPTY_MESSAGE);
    expect(() => htmlFileToMarkdown('<p>' + 'a'.repeat(512_001) + '</p>')).toThrow(HTML_FILE_TOO_LARGE_MESSAGE);
  });

  it('.md 경로는 그대로', async () => {
    const out = await importLocalFile(fakeFile('a.md', '<b>x</b>'));
    expect(out.markdown).toBe('<b>x</b>');
  });

  it('app.ts: accept에 .html·.htm, 가져오기 요약도 .html 포함', () => {
    const src = readFileSync('src/ui/app.ts', 'utf8');
    expect(src).toContain("fileInput.accept = '.rpage,.md,.txt,.html,.htm,.hwpx,.pptx,.hwp,.docx'; // 0139·0140·0154·0172");
    expect(src).toContain('if (/\\.(md|txt|html?)$/i.test(file.name)) {');
  });
});
