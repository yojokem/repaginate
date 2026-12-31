import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LANDING_COPY_V1_1 } from '../../src/ui/landing';

const app = readFileSync('src/ui/app.ts', 'utf8');
const landing = readFileSync('src/ui/landing.ts', 'utf8');

describe('0076 766-Muse 카피 2곳', () => {
  it('랜딩 CTA 아래 마이크로카피 원문 그대로, CTA 행 바로 뒤', () => {
    expect(LANDING_COPY_V1_1.ko.ctaNote).toBe('가입 없이, 붙여넣으면 쪽 나눔부터 바로 볼 수 있어요.');
    expect(landing).toContain('hero.append(h1, lead, ctaRow, ctaNote, trust);');
  });
  it('저장 가능 상태에서만 원문 무수정 안내, 막힘 상태는 힌트 3종 우선', () => {
    expect(app).toContain("const SAVE_READY_NOTE = '저장해도 원문은 바뀌지 않아요. PDF만 새로 만들어요.';");
    expect(app).toMatch(/if \(pdf\) \{[\s\S]*?saveHint\.textContent = SAVE_READY_NOTE;[\s\S]*?\} else \{[\s\S]*?saveHint\.textContent = SAVE_HINT\[why\];/);
  });
});
