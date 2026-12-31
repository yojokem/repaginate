import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/ui/styles.css', 'utf8');
const app = readFileSync('src/ui/app.ts', 'utf8');

describe('0068 UX-1·UX-2 모바일 크롬·터치 40px', () => {
  const mob = css.slice(css.indexOf('/* 0068 UX-1'));
  it('640px 이하 헤더 한 줄 가로 스크롤 + PDF 저장 우측 고정', () => {
    expect(mob).toMatch(/@media \(max-width: 640px\)[\s\S]*\.rp-toolbar \{[^}]*flex-wrap: nowrap;[^}]*overflow-x: auto;/);
    expect(mob).toMatch(/\.rp-toolbar button\.rp-primary \{[^}]*position: sticky;[^}]*right: 0;/);
  });
  it('헤더·푸터·배너 버튼 min-height 40px, 푸터 44px', () => {
    for (const sel of ['.rp-toolbar button', '.rp-iab-actions button', '.rp-footer button']) {
      expect(mob).toMatch(new RegExp(sel.replace(/\./g, '\\.') + ' \\{[^}]*min-height: 40px;'));
    }
    expect(mob).toMatch(/\.rp-footer \{[^}]*min-height: 44px;/);
  });
  it('토스트 버튼 찌그러짐 방지(741)', () => {
    expect(css).toMatch(/\.rp-toast button \{[^}]*flex-shrink: 0;[^}]*white-space: nowrap;[^}]*min-height: 40px;/);
    expect(css).toMatch(/\.rp-toast \{[^}]*word-break: keep-all;/);
  });
  it('기록 지우기: 보이는 글자 6자, 접근 이름 불변', () => {
    expect(app).toContain("wipeBtn.textContent = '기록 지우기'");
    expect(app).toContain("wipeBtn.setAttribute('aria-label', '기기 기록 지우기')");
  });
});

describe('0069 LOW-744-2 비활성 저장 버튼 이유', () => {
  it('747 문구 3종 원문 그대로', () => {
    for (const t of ['먼저 본문을 입력하면 PDF를 저장할 수 있어요.', '조판 중이에요. 끝나면 저장할 수 있어요.', '오류를 고치면 다시 저장할 수 있어요.']) {
      expect(app).toContain(`'${t}'`);
    }
  });
  it('오류 경로 2곳은 error 이유, aria-describedby 연결·해제', () => {
    expect(app.match(/setLatestPdf\(null, 'error'\)/g)?.length).toBe(2);
    expect(app).toContain("exportPdfBtn.setAttribute('aria-describedby', saveHint.id)");
    expect(app).toContain("exportPdfBtn.removeAttribute('aria-describedby')");
  });
  it('활성 버튼은 조판 예약 때 건드리지 않음(LOW-744-1 잠금은 v0.2)', () => {
    expect(app).toMatch(/if \(!latestPdf\) setLatestPdf\(null, /);
  });
});
