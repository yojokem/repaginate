import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { ENABLE_PRO_UI, PRO_MODAL_COPY } from '../../src/ui/pro-modal';
import { expectProSwitchIntact } from '../helpers/pro-switch';

const src = readFileSync('src/ui/pro-modal.ts', 'utf8');
const css = readFileSync('src/ui/styles.css', 'utf8');
const start = css.indexOf('/* 0086 ');
const next = css.indexOf('/* 00', start + 1);
const block = css.slice(start, next === -1 ? undefined : next);

describe('0086 Pro 모달 첫 화면 제목 표시 · 터치 40px · keep-all (865-클로드C)', () => {
  it('제목이 첫 포커스 대상이고 열 때 맨 위로 돌아간다', () => {
    expect(src).toMatch(/heading\.tabIndex = -1;/);
    expect(src).toMatch(/heading\.autofocus = true;/);
    expect(src).toMatch(/dialog\.showModal\(\);\s*\/\/[^\n]*\n\s*heading\.focus\(\{ preventScroll: true \}\);\s*dialog\.scrollTop = 0;/);
  });
  it('모달 전용 CSS: 세로 스크롤 · keep-all · 터치 40px', () => {
    expect(start).toBeGreaterThan(-1);
    expect(block).toMatch(/\.rp-pro-modal \{[^}]*max-height: calc\(100dvh - 24px\);[^}]*overflow-y: auto;[^}]*word-break: keep-all;/);
    expect(block).toMatch(/\.rp-pro-modal \.rp-pro-cta, \.rp-pro-modal input, \.rp-pro-modal button \{[^}]*min-height: 40px;/);
    expect(src).toMatch(/buyLink\.className = 'rp-pro-cta';/);
  });
  it('경계 불변: ENABLE_PRO_UI=false · 카피 848 정본 개수 그대로', () => {
    expectProSwitchIntact();
    expect(PRO_MODAL_COPY.ko.bullets).toHaveLength(8);
    expect(PRO_MODAL_COPY.en.bullets).toHaveLength(8);
    expect(PRO_MODAL_COPY.ko.title).toBe('편집은 무료, Pro는 시간을 아낍니다');
  });
});
