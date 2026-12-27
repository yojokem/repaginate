import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  clipboardHtmlToMarkdown,
  extractClipboardMarkdown,
  insertTextAtSelection,
} from '../../src/lib/paste-html';
import {
  buildInAppGuidance,
  detectMobileEnv,
  resolveInAppUiPolicy,
} from '../../src/lib/mobile-env';

function makeClipboard(plain: string, html = '') {
  return {
    getData(format: string): string {
      if (format === 'text/plain') return plain;
      if (format === 'text/html') return html;
      return '';
    },
  };
}

describe('AC-2 (#471) — <textarea> 네이티브 paste 핸들러 · HTML→Markdown 구조 보존', () => {
  it('1. 노션/웹 HTML 붙여넣기 시 제목·목록·표·굵기·안전 링크를 마크다운으로 보존하고 script/javascript:를 차단한다', () => {
    const html = `
      <html><body>
        <script>alert('xss')</script>
        <h1>주간 회의록</h1>
        <p>핵심 결정: <strong>출시 일정 확정</strong> 및 <a href="https://repaginate.app">공식 링크</a>, <a href="javascript:alert(1)">위험링크</a></p>
        <ul>
          <li><input type="checkbox" checked /> Gate A 완료</li>
          <li><input type="checkbox" /> Gate B 점검</li>
        </ul>
        <table>
          <tr><th>구분</th><th>상태</th></tr>
          <tr><td>로컬 조판</td><td>정상 | 통과</td></tr>
        </table>
      </body></html>
    `;
    const out = extractClipboardMarkdown(makeClipboard('주간 회의록 핵심 결정', html));
    expect(out).not.toBeNull();
    expect(out).toContain('# 주간 회의록');
    expect(out).toContain('**출시 일정 확정**');
    expect(out).toContain('[공식 링크](https://repaginate.app)');
    expect(out).toContain('위험링크');
    expect(out).not.toContain('javascript:');
    expect(out).not.toContain('alert');
    expect(out).toContain('- [x] Gate A 완료');
    expect(out).toContain('- [ ] Gate B 점검');
    expect(out).toContain('| 구분 | 상태 |');
    expect(out).toContain('| 로컬 조판 | 정상 / 통과 |');
  });

  it('2. Google Docs 래퍼 <b style="font-weight:normal" id="docs-internal-guid-...">가 전체 문서를 굵게 오염시키지 않는다', () => {
    const gdocsHtml = `
      <b style="font-weight:normal;" id="docs-internal-guid-1234">
        <p><span style="font-weight:700">중요 제목</span> 일반 본문입니다.</p>
      </b>
    `;
    const md = clipboardHtmlToMarkdown(gdocsHtml);
    expect(md).toBe('**중요 제목** 일반 본문입니다.');
  });

  it('3. KaTeX 수식 복사 시 .katex-html 중복 글리프를 버리고 <annotation encoding="application/x-tex"> 원문을 추출한다', () => {
    const katexHtml = `
      <p>에너지 공식은
        <span class="katex">
          <span class="katex-mathml"><math><semantics><mrow><mi>E</mi></mrow><annotation encoding="application/x-tex">E = mc^2</annotation></semantics></math></span>
          <span class="katex-html" aria-hidden="true">E=mc2</span>
        </span>
        입니다.
      </p>
    `;
    const md = clipboardHtmlToMarkdown(katexHtml);
    expect(md).toContain('$E = mc^2$');
    expect(md).not.toContain('E=mc2');
  });

  it('4. 코드 편집기에서 이미 마크다운 구조가 있는 텍스트를 붙여넣으면 text/plain 원문을 보존한다', () => {
    const plainMd = `# 제목\n\n\`\`\`ts\nconst x = 1;\n\`\`\``;
    const vscodeHtml = `<div style="color:#fff"><span># 제목</span></div>`;
    const out = extractClipboardMarkdown(makeClipboard(plainMd, vscodeHtml));
    expect(out).toBe(plainMd);
  });

  it('5. 선택 영역 중간에 붙여넣을 때 커서 위치와 한글 NFD→NFC 정규화가 정확히 동작한다', () => {
    const nfd = '한글'.normalize('NFD');
    const pasted = extractClipboardMarkdown(makeClipboard(`${nfd}─메모`)) ?? '';
    expect(pasted).toBe('한글—메모');

    const inserted = insertTextAtSelection('앞부분 [교체대상] 뒷부분', 4, 10, pasted);
    expect(inserted.value).toBe('앞부분 한글—메모 뒷부분');
    expect(inserted.cursor).toBe(4 + '한글—메모'.length);
  });

  it('6. src/ 전체에서 navigator.clipboard.readText() 호출이 0건이다 (#471 iOS 2중 팝업 · 인앱 NotAllowedError 원천 차단)', () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const full = join(dir, name);
        return statSync(full).isDirectory() ? walk(full) : [full];
      });
    const srcRoot = new URL('../../src', import.meta.url).pathname;
    for (const file of walk(srcRoot)) {
      if (!file.endsWith('.ts')) continue;
      const content = readFileSync(file, 'utf8');
      expect(content).not.toMatch(/clipboard\.readText\s*\(/);
    }
  });
});

describe('AC-2 (#468) — 인앱 WebView 감지 시 버튼 숨김 · 외부 열기 안내 배너 동작 조건 표', () => {
  it('7. 4개 환경 조건표(데스크톱 · iOS Safari · 인앱 canShare 미지원 · 인앱 canShare 지원)가 정확히 분기한다', () => {
    // (A) 데스크톱 일반 브라우저
    const desktop = detectMobileEnv('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Chrome/131.0');
    expect(resolveInAppUiPolicy(desktop, null)).toEqual({
      showExternalOpenBanner: false,
      showClipboardReadButton: false,
      hideDirectBlobDownloadBtn: false,
      pdfToolbarMode: 'blob_download',
      pdfButtonLabel: 'PDF 저장',
    });

    // (B) iOS Safari 일반 브라우저
    const iosSafari = detectMobileEnv('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Version/18.1 Mobile Safari/604.1');
    expect(resolveInAppUiPolicy(iosSafari, null)).toEqual({
      showExternalOpenBanner: false,
      showClipboardReadButton: false,
      hideDirectBlobDownloadBtn: false,
      pdfToolbarMode: 'ios_preview_or_share',
      pdfButtonLabel: 'PDF 저장',
    });

    // (C) 인스타그램/카톡/FB/LINE/네이버 인앱 WebView + canShare({files}) 미지원 → 직접 Blob 다운로드 버튼 숨김 + 배너 노출
    for (const ua of [
      'Mozilla/5.0 (Linux; Android 14) Instagram 310.0.0',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) KAKAOTALK 10.5',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) [FBAN/FBIOS;FBAV/450.0]',
      'Mozilla/5.0 (Linux; Android 14) Line/14.0.0',
      'Mozilla/5.0 (Linux; Android 14) NAVER(inapp; search; 1000)',
    ]) {
      const iab = detectMobileEnv(ua);
      const policy = resolveInAppUiPolicy(iab, { canShare: () => false });
      expect(policy.showExternalOpenBanner).toBe(true);
      expect(policy.showClipboardReadButton).toBe(false);
      expect(policy.hideDirectBlobDownloadBtn).toBe(true);
      expect(policy.pdfToolbarMode).toBe('inapp_external_open');
      expect(policy.pdfButtonLabel).toBe('외부 브라우저로 열기');
      expect(buildInAppGuidance(iab).length).toBeGreaterThan(15);
    }

    // (D) 인앱 WebView + Web Share API canShare({files}) 지원 → <a download> 대신 OS 공유 시트 모드 + 배너 노출 유지
    const kakaoShare = detectMobileEnv('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) KAKAOTALK 10.5');
    expect(
      resolveInAppUiPolicy(kakaoShare, {
        canShare: () => true,
        share: async () => {},
      }),
    ).toEqual({
      showExternalOpenBanner: true,
      showClipboardReadButton: false,
      hideDirectBlobDownloadBtn: true,
      pdfToolbarMode: 'inapp_web_share',
      pdfButtonLabel: 'PDF 공유·저장',
    });
  });
});
