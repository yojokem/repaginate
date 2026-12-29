import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { formatEdit, type FormatEdit } from '../../src/ui/format';
import { markdownToTypst } from '../../src/core/transpile';

const apply = (v: string, ed: FormatEdit) => v.slice(0, ed.start) + ed.insert + v.slice(ed.end);

describe('0039 LOW-537-4 굵게·기울임 가장자리·토글', () => {
  it('앞뒤 공백은 표식 밖', () => {
    expect(apply('가 나다 라', formatEdit('bold', '가 나다 라', 1, 5))).toBe('가 **나다** 라');
  });
  it('굵게 두 번 누르면 해제 (선택이 표식 포함 / 표식 안쪽 둘 다)', () => {
    const v = '가 나다';
    const once = formatEdit('bold', v, 2, 4);
    const v1 = apply(v, once);
    expect(v1).toBe('가 **나다**');
    expect(apply(v1, formatEdit('bold', v1, once.selStart, once.selEnd))).toBe(v);
    expect(apply(v1, formatEdit('bold', v1, 2, v1.length))).toBe(v);
  });
  it('기울임 토글, 굵은 글씨를 기울임 해제로 오인하지 않음', () => {
    const v = '*가*';
    expect(apply(v, formatEdit('italic', v, 1, 2))).toBe('가');
    expect(apply(v, formatEdit('italic', v, 0, 3))).toBe('가');
    const b = '**가**';
    expect(apply(b, formatEdit('italic', b, 2, 3))).toBe('***가***');
    expect(apply(b, formatEdit('italic', b, 0, 5))).toBe('***가***');
  });
  it('굵고 기울인 글씨에서 굵게만 해제', () => {
    const v = '***가***';
    expect(apply(v, formatEdit('bold', v, 3, 4))).toBe('*가*');
  });
});

describe('0039 인용 묶음 (537 요청)', () => {
  it('이어진 > 줄은 인용 1개, 빈 > 줄은 문단 나눔, 앞뒤 빈 > 제거', () => {
    const t = markdownToTypst('> \n> 첫 줄\n> 둘째 줄\n>\n> 셋째\n>\n\n본문');
    expect(t.match(/#quote\(block: true\)/g)?.length).toBe(1);
    expect(t).toContain('#quote(block: true)[첫 줄\n둘째 줄\n\n셋째]');
    expect(t).toContain('본문');
  });
  it('빈 > 줄만 있으면 인용 없음', () => {
    expect(markdownToTypst('>\n>\n본문')).not.toContain('#quote');
  });
});

describe('0039 LOW-537-1~3 CSS·접근성', () => {
  const css = readFileSync('src/ui/styles.css', 'utf8');
  it('0037 툴바·도움말 블록이 쓰는 var는 모두 :root에 정의됨', () => {
    const block = css.slice(css.indexOf('/* 0037 편집 보조 툴바'), css.indexOf('.rp-preview {'));
    const root = css.slice(0, css.indexOf('* { box-sizing'));
    const used = [...block.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(0);
    for (const v of used) expect(root.includes(`${v}:`), v).toBe(true);
    expect(block).not.toMatch(/var\(--ink\)/);
  });
  it('도움말 버튼 sticky 고정, 도움말 Tab 트랩', () => {
    expect(css).toMatch(/\.rp-format-help \{[^}]*position: sticky;[^}]*right: 0;/);
    const app = readFileSync('src/ui/app.ts', 'utf8');
    expect(app).toMatch(/onHelpTab = [\s\S]*?helpOverlay\.hidden[\s\S]*?'Tab'[\s\S]*?preventDefault[\s\S]*?document\.addEventListener\('keydown', onHelpTab\)/); // 0040 LOW-540-2: document 단계
  });
});
