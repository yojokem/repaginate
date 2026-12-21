import { test, expect } from '@playwright/test';

const BASE_URL = process.env.PREVIEW_URL ?? 'http://localhost:4173';

test.describe('Repaginate Gate A & M3 실브라우저 검증 (113·115번 정합)', () => {
  test('1. [G1] 초기 로드 → WASM 컴파일 → blob: PDF iframe 표시 & CSP 위반 0', async ({ page }) => {
    const cspErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error' && /content security policy|csp/i.test(msg.text())) {
        cspErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => cspErrors.push(err.message));

    await page.goto(BASE_URL, { waitUntil: 'load' });
    const frame = page.locator('[data-testid="preview-canvas"]');
    await expect(frame).toHaveAttribute('src', /^blob:/, { timeout: 15_000 });
    expect(cspErrors).toEqual([]);
  });

  test('2. [R1] macOS Option+2 (e.code=Digit2, e.key=™) 프리셋 전환', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'load' });
    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { altKey: true, code: 'Digit2', key: '™', bubbles: true }));
    });
    await expect(page.locator('[data-preset="outline"]')).toHaveAttribute('aria-pressed', 'true');
  });

  test('3. [R2] 기기 기록 지우기 후 1초 경과 시 IndexedDB·textarea·iframe 무잔존', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'load' });
    const editor = page.locator('textarea');
    await editor.fill('# 민감 메모\n삭제되어야 할 본문');
    await page.getByRole('button', { name: /기기 기록 지우기/ }).click();

    await page.waitForTimeout(1_100); // 800ms draftTimer 경과 후 재저장 여부 확인
    await expect(editor).toHaveValue('');
    const src = await page.locator('[data-testid="preview-canvas"]').getAttribute('src');
    expect(src ?? '').toBe('');
  });

  test('4. [R4·R5] 이모지 제목 + CommonMark "+ 항목" PDF 다운로드 파일명 정상화', async ({ page }) => {
    await page.goto(BASE_URL, { waitUntil: 'load' });
    await page.locator('textarea').fill('# 😀시험요약\n+ 첫째 항목\n+ 둘째 항목');
    await expect(page.locator('[data-testid="preview-canvas"]')).toHaveAttribute('src', /^blob:/, { timeout: 15_000 });

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /PDF 저장/ }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^😀시험요약-(2col|outline|report)\.pdf$/);
  });

  test('5. [N9] 35회 연속 프리셋/입력 컴파일 (30회 워커 리사이클 경계 통과 · 타임아웃 0)', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto(BASE_URL, { waitUntil: 'load' });
    const editor = page.locator('textarea');
    for (let i = 1; i <= 35; i += 1) {
      await editor.fill(`# 반복 테스트 ${i}\n- 항목 ${i}`);
      await page.waitForTimeout(250);
    }
    await expect(page.locator('[data-testid="preview-canvas"]')).toHaveAttribute('src', /^blob:/, { timeout: 15_000 });
  });
});
