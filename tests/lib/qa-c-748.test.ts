import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { MAX_CLIPBOARD_HTML_CHARS, clipboardHtmlToMarkdown, shouldUpgradeHtmlPaste } from '../../src/lib/paste-html';

describe('736 P1 회귀 고정 (0067, 소스 수준)', () => {
  const app = readFileSync('src/ui/app.ts', 'utf8');
  it('latestPdf 대입은 setLatestPdf 안 1곳뿐이다', () => {
    expect(app.match(/\blatestPdf\s*=(?!=)\s*\w+/g)).toEqual(['latestPdf = pdf']);
  });
  it('저장 버튼 비활성은 latestPdf 와 함께 맞춘다', () => {
    expect(app).toContain('exportPdfBtn.disabled = pdf === null');
  });
});

describe('붙여넣기 HTML 상한', () => {
  const wrap = (n: number) => '<h1>T</h1><p>' + 'a'.repeat(n - 17) + '</p>';
  it('상한 길이까지는 변환한다', () => {
    const html = wrap(MAX_CLIPBOARD_HTML_CHARS);
    expect(html.length).toBe(MAX_CLIPBOARD_HTML_CHARS);
    expect(clipboardHtmlToMarkdown(html)).toContain('# T');
  });
  it('1자라도 넘으면 변환하지 않고 일반 텍스트 붙여넣기에 맡긴다', () => {
    const html = wrap(MAX_CLIPBOARD_HTML_CHARS + 1);
    expect(clipboardHtmlToMarkdown(html)).toBe('');
    expect(shouldUpgradeHtmlPaste('T', html)).toBe(false);
  });
});
