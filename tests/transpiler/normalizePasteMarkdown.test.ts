import { describe, it, expect } from 'vitest';
import { normalizePaste, normalizePasteMarkdown } from '../../src/normalizePaste';

describe('normalizePasteMarkdown (#281 이식분)', () => {
  it('노션 2단 중첩 불릿(탭 + •/◦)을 2칸 들여쓰기 "-"로 바꾼다', () => {
    expect(normalizePasteMarkdown('제목\n\t• 항목\n\t\t◦ 하위')).toBe('제목\n  - 항목\n    - 하위');
  });

  it('체크박스 ☐/□ · ☑/✓/✔ 를 마크다운 체크박스로 바꾼다', () => {
    expect(normalizePasteMarkdown('☐ 할일\n☑ 완료\n✓ 완료2\n✔ 완료3\n□ 빈칸')).toBe(
      '- [ ] 할일\n- [x] 완료\n- [x] 완료2\n- [x] 완료3\n- [ ] 빈칸',
    );
  });

  it('제로폭 공백(\\u200B)·BOM(\\uFEFF)을 제거하고 연속 빈 줄을 2줄로 축약한다', () => {
    expect(normalizePasteMarkdown('A\u200B\n\n\n\nB\uFEFF')).toBe('A\n\nB');
  });

  it('NBSP(U+00A0)는 일반 공백으로 바꾸지 않는다 (#281 회귀 방지)', () => {
    expect(normalizePasteMarkdown('A\u00A0B')).toBe('A\u00A0B');
    expect(normalizePaste('A\u00A0B')).toBe('A\u00A0B');
  });

  it('CRLF/CR을 LF로 통일하고 앞뒤 공백을 trim한다', () => {
    expect(normalizePasteMarkdown('\r\n  제목\r본문  \r\n')).toBe('제목\n본문');
  });

  it('코드 펜스(```) 내부의 불릿·탭·체크박스는 원문을 보존한다', () => {
    const code = '```\n\t• not a bullet\n☐ not a task\n```';
    expect(normalizePasteMarkdown(code)).toBe(code);
  });

  it('일반 마크다운 코드블록·표(| a | b |)는 무손상 통과한다', () => {
    const md = '| a | b |\n|---|---|\n| 1 | 2 |\n\n```ts\nconst x = 1;\n```';
    expect(normalizePasteMarkdown(md)).toBe(md);
  });

  it('1단계 문자 정규화(한글 구간 NFC·U+2500→U+2014)를 함께 적용하고 멱등이다', () => {
    const once = normalizePasteMarkdown('한글'.normalize('NFD') + ' ─ ');
    expect(once).toBe('한글 —');
    expect(normalizePasteMarkdown(once)).toBe(once);
  });

  it('F9. 펜스 내부에는 ZWSP/BOM 제거·3줄+ 개행 축약·trim을 적용하지 않고 펜스 밖만 정규화한다', () => {
    const fenced = '```\nA\u200B\n\n\n\nB  \n```';
    expect(normalizePasteMarkdown(fenced)).toBe(fenced);

    const mixed = '  제목\u200B\n\n\n\n```\n코드\u200B\n\n\n\n끝  \n```\n본문\u200B  ';
    expect(normalizePasteMarkdown(mixed)).toBe('제목\n\n```\n코드\u200B\n\n\n\n끝  \n```\n본문');
  });

  it('N2. 1단계 normalizePaste(U+2500→U+2014·한글 NFC)도 펜스 내부에는 적용되지 않는다', () => {
    const fenced = '```\n├── foo\n' + '한글'.normalize('NFD') + '\n```';
    expect(normalizePasteMarkdown(fenced)).toBe(fenced);

    const mixed = '밖─' + '한글'.normalize('NFD') + '\n```\n안─\n```';
    expect(normalizePasteMarkdown(mixed)).toBe('밖—한글\n```\n안─\n```');
  });
});
