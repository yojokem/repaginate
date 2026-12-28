import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { buildTypstPreamble } from '../../src/templates/presets';
import { markdownToTypst } from '../../src/core/transpile';
import { buildSummaryCard } from '../../src/core/summary-card';
import { paragraphsToMarkdown } from '../../src/lib/doc-import/hwp5-bodytext';

/**
 * 405-클로드 · 407-클로드D §4-3 · 410-Gemini#01 §2 #3 정합:
 * typst.ts 0.7.0 대체 검증 스크립트(scripts/verify/typst-golden.mjs)가 사용할
 * 3종 기준 .typ 픽스처(0007-two-col · 0008-summary-card · 0011-hwp5-escape)의 결정적 생성 정본.
 */
export const GOLDEN_TYPST_SOURCES = Object.freeze({
  '0007-two-col': () => {
    const md = [
      '# 2단 조판 및 수동 페이지 나눔 기준본',
      '',
      '## 1. 레이아웃 여백과 글자 크기',
      '- 여백 15mm · 본문 9.5pt · 단 간격 7mm 기준선 확인',
      '- 한국어 본문과 영문/숫자 2027-01-05 표기 혼재 테스트',
      '',
      '| 항목 | 기준값 | 비고 |',
      '| --- | --- | --- |',
      '| 단 구성 | 2단 | gutter 7mm |',
      '| 페이지 나눔 | 수동 | pagebreak |',
      '',
      '<!-- pagebreak -->',
      '',
      '## 2. 다음 페이지 시작',
      '1. 수동 페이지 나눔 이후 첫 문단이 2쪽 상단에 배치되는지 확인한다.',
      '2. 코드 블록과 인라인 `const ok = true` 표기가 깨지지 않아야 한다.',
    ].join('\n');
    return `${buildTypstPreamble('2col', false, { marginMm: 15, fontPt: 9.5 })}\n${markdownToTypst(md)}\n`;
  },

  '0008-summary-card': () => {
    const md = [
      '# Repaginate v0.1 출시 점검 요약 카드',
      '## 1. 조판 품질',
      '### 2단 레이아웃 및 여백 고정',
      '### 한국어 서브셋 폰트 SHA-256 고정',
      '## 2. 입력 및 호환성',
      '### 노션 복붙 구조 보존',
      '### 인앱 WebView 외부 브라우저 안내',
      '## 3. 보안 및 경계',
      '### 로컬 브라우저 처리 · 원문 업로드 0',
      '### HWPX/PPTX 보안 게이트 S-1~S-13',
      '## 4. 운영 준비',
      '### 이용약관 · 개인정보처리방침 · 환불 안내',
    ].join('\n');
    return buildSummaryCard(md, false).typst;
  },

  '0011-hwp5-escape': () => {
    const hwpParagraphs = [
      '2027년 HWP 5.x 원문 이스케이프 기준본',
      '# 제목 마커가 아닌 일반 문단과 **별표 강조 아님** · `백틱 아님`',
      '[라벨](https://example.com) 및 짝 없는 대괄호 [열림만',
      '경로 표기 C:\\Users\\docs\\report.hwp 및 주석 기호 // 그대로 출력',
      '= 등호 시작 줄과 + 더하기 시작 줄, - 하이픈 시작 줄, 1. 번호 시작 줄',
      '가격 $29 및 메일 기호 @ 그대로 출력',
    ];
    const escapedMd = paragraphsToMarkdown(hwpParagraphs);
    return `${buildTypstPreamble('report', false)}\n${markdownToTypst(escapedMd)}\n`;
  },
});

describe('tests/golden/typst — 405-클로드 · 407-클로드D §4-3 정합 3종 기준 .typ 픽스처 무결성', () => {
  const cases = Object.keys(GOLDEN_TYPST_SOURCES) as Array<keyof typeof GOLDEN_TYPST_SOURCES>;

  it('1. 0007-two-col · 0008-summary-card · 0011-hwp5-escape .typ 파일이 현행 3bcdac4 생성 결과와 바이트 단위 일치한다', () => {
    for (const id of cases) {
      const filePath = new URL(`./typst/${id}.typ`, import.meta.url);
      const onDisk = readFileSync(filePath, 'utf8');
      const expected = GOLDEN_TYPST_SOURCES[id]();
      expect(onDisk).toBe(expected);
      expect(onDisk.includes('\u0000')).toBe(false);
      expect(onDisk).toContain('RepaginateSansKR');
    }
  });

  it('2. 0007은 2단+수동 pagebreak, 0008은 1쪽 요약 카드, 0011은 HWP5 특수문자($·@ 포함) 리터럴 이스케이프를 포함한다', () => {
    const f0007 = readFileSync(new URL('./typst/0007-two-col.typ', import.meta.url), 'utf8');
    expect(f0007).toContain('columns: 2');
    expect(f0007).toContain('size: 9.5pt');
    expect(f0007).toContain('#pagebreak(weak: true)');

    const f0008 = readFileSync(new URL('./typst/0008-summary-card.typ', import.meta.url), 'utf8');
    expect(f0008).toContain('#set page(paper: "a4", margin: 16mm');
    expect(f0008).toContain('Repaginate v0.1 출시 점검 요약 카드');

    const f0011 = readFileSync(new URL('./typst/0011-hwp5-escape.typ', import.meta.url), 'utf8');
    expect(f0011).toContain('\\# 제목 마커가 아닌 일반 문단');
    expect(f0011).toContain('\\*\\*별표 강조 아님\\*\\*');
    expect(f0011).toContain('\\`백틱 아님\\`');
    expect(f0011).toContain('C:\\\\Users\\\\docs\\\\report.hwp');
    expect(f0011).toContain('\\/\\/');
    expect(f0011).toContain('\\$29');
    expect(f0011).toContain('\\@');
    expect(f0011).not.toContain('#link(');
  });
});
