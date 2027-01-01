import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { formatEdit, formatFromKey, FORMAT_ORDER, FORMAT_META, SHORTCUT_ROWS, TABLE_TEMPLATE, type FormatEdit } from '../../src/ui/format';
import { markdownToTypst } from '../../src/core/transpile';

const apply = (v: string, ed: FormatEdit) => v.slice(0, ed.start) + ed.insert + v.slice(ed.end);
const sel = (v: string, ed: FormatEdit) => apply(v, ed).slice(ed.selStart, ed.selEnd);

describe('0037 편집 보조: formatEdit (531 A-1)', () => {
  it('굵게·기울임: 선택 감싸기, 선택 유지', () => {
    const v = '안녕 세상';
    const b = formatEdit('bold', v, 3, 5);
    expect(apply(v, b)).toBe('안녕 **세상**');
    expect(sel(v, b)).toBe('세상');
    const i = formatEdit('italic', v, 0, 2);
    expect(apply(v, i)).toBe('*안녕* 세상');
  });
  it('굵게: 선택 없으면 자리표시를 넣고 그 부분 선택', () => {
    const b = formatEdit('bold', 'ab', 1, 1);
    expect(apply('ab', b)).toBe('a**굵은 글씨**b');
    expect(sel('ab', b)).toBe('굵은 글씨');
  });
  it('굵게: 선택 끝 공백은 표식 밖', () => {
    expect(apply('가나 다', formatEdit('bold', '가나 다', 0, 3))).toBe('**가나** 다');
  });
  it('제목·목록·인용: 여러 줄 접두, 빈 줄 건너뜀, 다시 누르면 해제', () => {
    const v = '하나\n\n둘';
    const l = formatEdit('list', v, 0, v.length);
    expect(apply(v, l)).toBe('- 하나\n\n- 둘');
    const v2 = apply(v, l);
    expect(apply(v2, formatEdit('list', v2, 0, v2.length))).toBe(v);
    const h = formatEdit('heading', '### 옛 제목', 2, 2);
    expect(apply('### 옛 제목', h)).toBe('옛 제목');
    expect(apply('본문', formatEdit('heading', '본문', 1, 1))).toBe('## 본문');
    expect(apply('a\nb', formatEdit('quote', 'a\nb', 2, 3))).toBe('a\n> b');
  });
  it('제목: 빈 줄이면 자리표시 선택', () => {
    const ed = formatEdit('heading', 'x\n\ny', 2, 2);
    expect(apply('x\n\ny', ed)).toBe('x\n## 제목\ny');
    expect(sel('x\n\ny', ed)).toBe('제목');
  });
  it('구분선·표: 앞뒤 빈 줄 확보, 표는 템플릿 텍스트만 넣고 첫 머리칸 선택 (531 A-5)', () => {
    const r = formatEdit('rule', '위', 1, 1);
    expect(apply('위', r)).toBe('위\n\n---\n');
    const t = formatEdit('table', '', 0, 0);
    expect(apply('', t)).toBe(TABLE_TEMPLATE + '\n');
    expect(sel('', t)).toBe('항목');
    const mid = formatEdit('table', 'a\n\nb', 2, 2);
    expect(apply('a\n\nb', mid)).toBe('a\n\n' + TABLE_TEMPLATE + '\n\nb');
  });
  it('삽입 결과는 조판기가 그대로 읽는다(표·구분선·인용·굵게)', () => {
    let v = '';
    for (const k of ['table', 'rule'] as const) v = apply(v, formatEdit(k, v, v.length, v.length));
    const typ = markdownToTypst(v);
    expect(typ).toContain('#table(');
    expect(typ).toContain('#line(length: 100%');
    expect(markdownToTypst('> 인용 **굵게**')).toBe('#quote(block: true)[인용 #strong[굵게]]');
    expect(markdownToTypst('>')).toBe('');
  });
  it('범위 밖 선택값은 잘라서 처리', () => {
    expect(apply('ab', formatEdit('bold', 'ab', -5, 99))).toBe('**ab**');
  });
});

describe('0037 단축키·도움말 (531 A-3·A-4·P-4)', () => {
  it('Ctrl/Cmd+B·I만, Alt·Shift 조합(AltGr 포함)은 제외', () => {
    const k = (key: string, o: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) =>
      formatFromKey({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...o });
    expect(k('b', { ctrlKey: true })).toBe('bold');
    expect(k('I', { metaKey: true })).toBe('italic');
    expect(k('b')).toBeNull();
    expect(k('b', { ctrlKey: true, altKey: true })).toBeNull();
    expect(k('b', { ctrlKey: true, shiftKey: true })).toBeNull();
    expect(k('s', { ctrlKey: true })).toBeNull();
  });
  it('버튼 순서 고정(529·531 P-2), 단축키 있는 버튼은 도움말 표에 있음', () => {
    expect(FORMAT_ORDER.map((k) => FORMAT_META[k].label)).toEqual(['제목', '굵게', '기울임', '목록', '인용', '구분선', '표 삽입', '각주']);
    for (const k of FORMAT_ORDER) {
      const key = FORMAT_META[k].key;
      if (key) expect(SHORTCUT_ROWS.some(([keys]) => keys.endsWith('+ ' + key))).toBe(true);
    }
  });
  it('도움말 표는 app.ts 실제 바인딩(S·Enter·Alt+1/2/3·Esc)을 모두 싣는다', () => {
    const src = readFileSync('src/ui/app.ts', 'utf8');
    expect(src).toMatch(/e\.key\.toLowerCase\(\) === 's'/);
    expect(src).toMatch(/e\.key === 'Enter'/);
    expect(src).toMatch(/presetFromAltKey\(e\)/);
    expect(src).toMatch(/e\.key === 'Escape'/);
    const keys = SHORTCUT_ROWS.map(([k]) => k).join('|');
    for (const want of ['+ S', '+ Enter', 'Alt + 1 / 2 / 3', 'Esc']) expect(keys).toContain(want);
  });
  it('undo 보존: execCommand insertText 우선, 값 통째 교체 0 (531 A-2)', () => {
    const src = readFileSync('src/ui/app.ts', 'utf8');
    // 0047: applyEdit 본체는 src/ui/dom-edit.ts로 이동(행동 테스트는 low-0042)
    const block = readFileSync('src/ui/dom-edit.ts', 'utf8');
    expect(block).toContain("execCommand('insertText'");
    expect(block).not.toMatch(/\.value\s*=[^=]/);
    expect(src).toContain('applyEditTo(textarea, document, ed)');
    expect(src).toMatch(/btn\.setAttribute\('aria-label', meta\.aria\)/);
    expect(src).toMatch(/closeHelp\(\)\) toast\.hidden = true/);
  });
});

describe('0037 카피 게이트·CSS (531 B·D·T·M-5)', () => {
  const copy = [...FORMAT_ORDER.flatMap((k) => [FORMAT_META[k].label, FORMAT_META[k].aria]), ...SHORTCUT_ROWS.flat(), '단축키 도움말', '단축키', '닫기', '서식'].join('\n');
  it('미출시·예고·비교 문구 0', () => {
    for (const w of ['변환', '공유', '링크', '권한', '만료', '회수', '암호', '곧', '예정', '블록', '이미지', '셀 편집', '오프라인', 'v0.', '0037']) {
      expect(copy.includes(w), w).toBe(false);
    }
  });
  it('툴바·도움말 CSS 신규 하드코딩 색 0, 640px 이하 목차 축소', () => {
    const css = readFileSync('src/ui/styles.css', 'utf8');
    const block = css.slice(css.indexOf('/* 0037 편집 보조 툴바'), css.indexOf('.rp-preview {'));
    expect(block).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(|hsl\(/);
    const mob = css.slice(css.indexOf('/* 0037 LOW-v02-1'));
    expect(mob).toMatch(/@media \(max-width: 640px\)[\s\S]*\.rp-outline \{[^}]*max-width: 45%[^}]*max-height: 30%/);
    expect(mob).toMatch(/\.rp-format-bar button \{ min-height: 40px; \}/);
  });
});
