import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { markdownToTypst, MAX_INPUT_BYTES } from '../../src/core/transpile';

describe('Notion/ChatGPT paste -> Typst 8 edge cases (#270)', () => {
  it('1. escapes Typst reserved chars in body text', () => {
    const out = markdownToTypst('가격 $29 / #태그 / test@a.com / <주의>');
    expect(out).toContain('\\$29');
    expect(out).toContain('\\#태그');
    expect(out).toContain('test\\@a.com');
    expect(out).toContain('\\<주의\\>');
    expect(out).not.toContain('가격 $29');
  });

  it('2. emits #strong[] for CJK+paren bold safely', () => {
    const out = markdownToTypst('**핵심(Core)**요약');
    expect(out).toContain('#strong[핵심(Core)]요약');
  });

  it('3. preserves raw chars inside inline & fenced code', () => {
    const out = markdownToTypst('`$29 #raw`\n```\nconst a = $1;\n```');
    expect(out).toContain('`$29 #raw`');
    expect(out).toContain('const a = $1;');
    expect(out).not.toContain('\\$29');
    expect(out).not.toContain('\\$1');
  });

  it('4. maps Notion task checkboxes to Unicode glyphs', () => {
    const out = markdownToTypst('- [ ] 미완료\n- [x] 완료');
    expect(out).toContain('- □ 미완료');
    expect(out).toContain('- ■ 완료');
  });

  it('5. converts horizontal rules to #line', () => {
    const rule = '#line(length: 100%, stroke: 0.5pt + luma(200))';
    expect(markdownToTypst('위\n\n---\n\n아래')).toContain(rule);
    expect(markdownToTypst('***')).toBe(rule);
  });

  it('6. blocks unsafe link schemes and allows https/mailto', () => {
    const unsafe = markdownToTypst('[클릭](javascript:alert(1))');
    expect(unsafe).not.toContain('#link(');
    expect(unsafe).toContain('클릭');
    expect(markdownToTypst('[문서](https://example.com)')).toContain('#link("https://example.com")[문서]');
    expect(markdownToTypst('[메일](mailto:a@b.com)')).toContain('#link("mailto:a@b.com")[메일]');
  });

  it('7. pads jagged markdown table rows to header column count', () => {
    const out = markdownToTypst('| A | B | C |\n|---|---|---|\n| 1 |');
    expect(out).toContain('columns: 3');
    expect(out).toContain('[#strong[A]]');
    // 헤더 3열 + 본문 1행(부족한 2칸은 빈 셀 []로 패딩)
    expect(out).toContain('[1], [], []');
  });

  it('8. preserves nested list indentation', () => {
    const out = markdownToTypst('- 상위\n  - 하위\n    - 최하위');
    const lines = out.split('\n');
    expect(lines).toContain('- 상위');
    expect(lines).toContain('  - 하위');
    expect(lines).toContain('    - 최하위');
  });
});

describe('84-클로드B C1: 64 KiB input boundary (65,536 B / 65,537 B)', () => {
  it('65,536 B 입력은 통과한다', () => {
    expect(MAX_INPUT_BYTES).toBe(65_536);
    const input = 'a'.repeat(65_536);
    expect(new TextEncoder().encode(input).byteLength).toBe(65_536);
    expect(() => markdownToTypst(input)).not.toThrow();
    expect(markdownToTypst(input)).toBe(input);
  });

  it('65,537 B 입력은 INPUT_TOO_LARGE로 차단한다', () => {
    const input = 'a'.repeat(65_537);
    expect(new TextEncoder().encode(input).byteLength).toBe(65_537);
    expect(() => markdownToTypst(input)).toThrow('INPUT_TOO_LARGE');
  });
});

describe('100-클로드B §2-4: 한글 64 KiB 경계 (3바이트 음절)', () => {
  it('한글 21,845자(65,535 B)는 통과한다', () => {
    const input = '가'.repeat(21_845);
    expect(new TextEncoder().encode(input).byteLength).toBe(65_535);
    expect(() => markdownToTypst(input)).not.toThrow();
    expect(markdownToTypst(input)).toBe(input);
  });

  it('한글 21,846자(65,538 B)는 INPUT_TOO_LARGE로 차단한다', () => {
    const input = '가'.repeat(21_846);
    expect(new TextEncoder().encode(input).byteLength).toBe(65_538);
    expect(() => markdownToTypst(input)).toThrow('INPUT_TOO_LARGE');
  });
});

describe('100-클로드B §2-1~§2-2 M1 반례 QA: F1~F5', () => {
  it('F1. 짝 없는 ] · [ 를 이스케이프한다 (본문·표 셀 포함)', () => {
    expect(markdownToTypst('본문 결과] 끝')).toBe('본문 결과\\] 끝');
    expect(markdownToTypst('여는 [ 괄호')).toBe('여는 \\[ 괄호');
    const table = markdownToTypst('| 결과] | B |\n|---|---|\n| 1 | 2 |');
    expect(table).toContain('[#strong[결과\\]]]');
  });

  it('F2. 짝 있는 인라인 코드는 보존하고 홑 백틱만 이스케이프한다', () => {
    expect(markdownToTypst('it`s 테스트')).toBe('it\\`s 테스트');
    expect(markdownToTypst('`$29 #raw`')).toBe('`$29 #raw`');
  });

  it('F3. 닫히지 않은 ``` 펜스는 출력 끝에서 자동으로 닫는다', () => {
    expect(markdownToTypst('```\nconst a = $1;')).toBe('```\nconst a = $1;\n```');
  });

  it('F4. 링크 URL 안의 백슬래시를 %5C로 인코딩한다', () => {
    expect(markdownToTypst('[링크](https://example.com/a\\)')).toBe('#link("https://example.com/a%5C")[링크]');
  });

  it('F5. // 줄 주석을 이스케이프해 본문이 사라지지 않는다', () => {
    expect(markdownToTypst('참고 // 이후')).toBe('참고 \\/\\/ 이후');
  });
});

describe('102-클로드B N1·F8: 중첩 강조·강조 안 링크 자리표시자 복원', () => {
  it('N1-a. 강조(**) 안 링크의 안쪽 자리표시자까지 복원한다', () => {
    expect(markdownToTypst('**[링크](https://example.com)**')).toBe(
      '#strong[#link("https://example.com")[링크]]',
    );
  });

  it('N1-b. 기울임(*) 안 굵게(**)의 안쪽 자리표시자까지 복원한다', () => {
    expect(markdownToTypst('*기울임 **굵게** 끝*')).toBe('#emph[기울임 #strong[굵게] 끝]');
  });

  it('N1-c. 중첩 등으로 결과에 NUL 자리표시자(TOK n)가 남지 않는다', () => {
    const out = markdownToTypst('**[링크](https://example.com)** 그리고 *기울임 **굵게** 끝*');
    expect(out).not.toContain('\u0000');
    expect(out).not.toContain('TOK');
  });
});

describe('102-클로드B N2: 1단계 normalizePaste 펜스 내부 미적용', () => {
  it('N2-a. 코드 펜스 안 트리 그림 U+2500(─)은 U+2014(—)로 바뀌지 않는다', () => {
    const fenced = '```\n├── foo\n└── bar\n```';
    expect(markdownToTypst(fenced)).toBe(fenced);
    expect(markdownToTypst(fenced)).not.toContain('\u2014');
    expect(markdownToTypst('a─b')).toBe('a—b'); // 펜스 밖은 기존대로 치환
  });

  it('N2-b. 코드 펜스 안 NFD 한글은 NFC로 합쳐지지 않고 원문 보존된다', () => {
    const nfd = '한글'.normalize('NFD');
    const fenced = '```\n' + nfd + '\n```';
    expect(markdownToTypst(fenced)).toBe(fenced);
    expect(markdownToTypst(nfd)).toBe('한글'); // 펜스 밖은 기존대로 NFC
  });
});

describe('104-클로드B N5·N10: 평문 줄 머리 =/+ 이스케이프 · NUL 스푸핑 차단', () => {
  it('N5. 일반 평문 줄 첫 글자 = / + 가 Typst 제목·목록 마커로 변형되지 않는다', () => {
    // 112-클로드B R5: `+ `(공백 동반)는 CommonMark 불릿으로 변환하므로, 공백 없는 `+10%` 평문으로 N5 회귀를 검증한다.
    expect(markdownToTypst('= 합계\n+10% 증가')).toBe('\\= 합계\n\\+10% 증가');
    expect(markdownToTypst('## 제목')).toBe('== 제목'); // 실제 마크다운 제목은 기존대로 변환
  });

  it('R5. CommonMark `+ ` 불릿을 `- ` 목록으로 변환한다 (중첩·체크박스 포함)', () => {
    expect(markdownToTypst('+ 첫째\n+ 둘째')).toBe('- 첫째\n- 둘째');
    expect(markdownToTypst('+ 상위\n  + 하위')).toBe('- 상위\n  - 하위');
    expect(markdownToTypst('+ [x] 완료\n+ [ ] 미완료')).toBe('- ■ 완료\n- □ 미완료');
    expect(markdownToTypst('+10% 인상\n+ **굵게**')).toBe('\\+10% 인상\n- #strong[굵게]');
  });

  it('N10. 입력에 섞인 U+0000 은 제거되어 자리표시자 오인 복원이 일어나지 않는다', () => {
    const out = markdownToTypst('\u0000TOK0\u0000**굵게**');
    expect(out).not.toContain('\u0000');
    expect(out).toBe('TOK0#strong[굵게]');
  });
});

describe('0197 · 조판이 스스로 넣는 글자', () => {
  it('체크박스 표시는 PDF 글꼴에 있는 글자다', () => {
    const py = readFileSync('scripts/fonts/build-subset.py', 'utf8');
    for (const [md, cp] of [['- [x] 가', 0x25a0], ['- [ ] 가', 0x25a1]] as const) {
      expect(markdownToTypst(md).codePointAt(2)).toBe(cp);
    }
    expect(py).toContain('U+25A0-25A1');
  });
});
