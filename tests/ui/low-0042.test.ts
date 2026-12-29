import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { applyEditTo, isShownWithin } from '../../src/ui/dom-edit';

const css = readFileSync('src/ui/styles.css', 'utf8');
const app = readFileSync('src/ui/app.ts', 'utf8');

describe('0042 LOW-545-3 (545-2·546-1은 0047 행동 테스트로 이동)', () => {
  it('LOW-545-3: 도움말 막은 --rp-scrim, 라이트·다크 모두 어두운 값', () => {
    const help = css.slice(css.indexOf('.rp-help {'), css.indexOf('.rp-help[hidden]'));
    expect(help).toContain('background: var(--rp-scrim);');
    expect(help).not.toContain('--rp-text');
    const defs = [...css.matchAll(/--rp-scrim:\s*rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/g)];
    expect(defs).toHaveLength(4); // 0043: 미디어 라이트·다크 2 + 수동 data-theme 라이트·다크 2
    for (const d of defs) {
      expect(Math.max(+d[1], +d[2], +d[3])).toBeLessThanOrEqual(40);
      expect(+d[4]).toBeGreaterThan(0.3);
    }
  });
});

// 0047 LOW-549-2: 소스 정규식 대신 dom-edit.ts를 직접 실행하는 행동 테스트
function fakeTa(value: string) {
  const calls: string[] = [];
  const ta = {
    value,
    focus: () => calls.push('focus'),
    setSelectionRange: (s: number, e: number) => calls.push(`sel:${s}-${e}`),
    setRangeText(text: string, s: number, e: number) { calls.push('setRangeText'); this.value = this.value.slice(0, s) + text + this.value.slice(e); },
    dispatchEvent: () => { calls.push('input'); return true; },
  };
  return { ta, calls };
}
const ED = { start: 0, end: 3, insert: '**abc**', selStart: 2, selEnd: 5 };

describe('0047 LOW-549-2 applyEditTo 행동', () => {
  it('execCommand 성공 + 값 일치 → setRangeText·input·warn 없음, 선택 복원', () => {
    const { ta, calls } = fakeTa('abc');
    const warns: string[] = [];
    applyEditTo(ta, { execCommand: () => { ta.value = '**abc**'; return true; } }, ED, (m) => warns.push(m), () => ({}) as Event);
    expect(ta.value).toBe('**abc**');
    expect(calls).not.toContain('setRangeText');
    expect(calls).not.toContain('input');
    expect(warns).toHaveLength(0);
    expect(calls.at(-1)).toBe('sel:2-5');
  });
  it('execCommand 성공 + 값 불일치(maxlength·IME) → 다시 쓰지 않고 warn 1회(중복 삽입 0)', () => {
    const { ta, calls } = fakeTa('abc');
    const warns: string[] = [];
    applyEditTo(ta, { execCommand: () => { ta.value = '**ab'; return true; } }, ED, (m) => warns.push(m), () => ({}) as Event);
    expect(ta.value).toBe('**ab');
    expect(calls).not.toContain('setRangeText');
    expect(warns).toHaveLength(1);
    expect(warns[0]).not.toContain('abc');
  });
  it('execCommand 없음 또는 false → setRangeText + input 1회', () => {
    for (const doc of [{}, { execCommand: () => false }]) {
      const { ta, calls } = fakeTa('abc');
      applyEditTo(ta, doc, ED, () => {}, () => ({}) as Event);
      expect(ta.value).toBe('**abc**');
      expect(calls.filter((c) => c === 'setRangeText')).toHaveLength(1);
      expect(calls.filter((c) => c === 'input')).toHaveLength(1);
    }
  });
  it('app.ts는 dom-edit.ts를 쓴다(내부 복제 없음)', () => {
    expect(app).toContain('applyEditTo(textarea, document, ed)');
    expect(app).toContain('isShownWithin(el, helpOverlay,');
    expect(app).not.toContain("document.execCommand('insertText'");
  });
});

describe('0047 LOW-549-2 isShownWithin 행동', () => {
  type N = { parentElement: N | null; d: string; v: string };
  const mk = (d: string, v: string, parent: N | null): N => ({ parentElement: parent, d, v });
  const st = (n: N) => ({ display: n.d, visibility: n.v });
  it('자신의 visibility hidden·collapse는 숨김, visible은 보임', () => {
    const root = mk('block', 'visible', null);
    for (const [v, want] of [['hidden', false], ['collapse', false], ['visible', true]] as const)
      expect(isShownWithin(mk('block', v, root), root, st), v).toBe(want);
  });
  it('조상 display:none은 숨김, 조상 visibility hidden은 자식이 visible이면 보임', () => {
    const root = mk('block', 'visible', null);
    expect(isShownWithin(mk('block', 'visible', mk('none', 'visible', root)), root, st)).toBe(false);
    expect(isShownWithin(mk('block', 'visible', mk('block', 'hidden', root)), root, st)).toBe(true);
  });
  it('root 자신·root 위쪽은 보지 않는다', () => {
    const outer = mk('none', 'visible', null);
    const root = mk('none', 'visible', outer);
    expect(isShownWithin(mk('block', 'visible', root), root, st)).toBe(true);
  });
});
