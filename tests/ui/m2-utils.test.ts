import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { markdownToTypst, MAX_INPUT_BYTES } from '../../src/core/transpile';
import { SAMPLE_DOCS } from '../../src/data/samples';
import { buildPdfFilename, detectMobileEnv, localDateStamp } from '../../src/lib/mobile-env';
import { ENABLE_PRO_UI, resolveFeatureGate } from '../../src/ui/pro-modal';
import { presetFromAltDigitCode, presetFromAltKey, truncateToUtf8Bytes } from '../../src/ui/app';
import { expectProSwitchIntact } from '../helpers/pro-switch';

const enc = new TextEncoder();

describe('M2 #300 — truncateToUtf8Bytes (100-클로드B §2-4 UTF-8 경계)', () => {
  it('1. 65,536 B 이하 입력은 무변경 통과한다', () => {
    const exact = 'a'.repeat(MAX_INPUT_BYTES);
    expect(truncateToUtf8Bytes(exact)).toBe(exact);
  });

  it('2. 한글 3바이트 21,846자(65,538 B)를 21,845자(65,535 B)로 깨짐 없이 절단한다', () => {
    const over = '가'.repeat(21_846);
    const trimmed = truncateToUtf8Bytes(over);
    expect(trimmed.length).toBe(21_845);
    expect(enc.encode(trimmed).byteLength).toBe(65_535);
    expect(trimmed.includes('\uFFFD')).toBe(false);
  });

  it('3. 4바이트 이모지 서로게이트 페어가 절단 경계에서 반쪽 깨지지 않는다', () => {
    const emojis = '😀'.repeat(16_385); // 65,540 B
    const trimmed = truncateToUtf8Bytes(emojis);
    expect(enc.encode(trimmed).byteLength).toBe(65_536);
    expect(Array.from(trimmed).length).toBe(16_384);
  });
});

describe('M2 #300 — detectMobileEnv & buildPdfFilename', () => {
  it('4. Instagram · KakaoTalk · FBAN 인앱 브라우저를 정확히 감지한다', () => {
    expect(detectMobileEnv('Mozilla/5.0 Instagram 300.0').isInAppBrowser).toBe(true);
    expect(detectMobileEnv('Mozilla/5.0 KAKAOTALK 10.0').isInAppBrowser).toBe(true);
    expect(detectMobileEnv('Mozilla/5.0 FBAN/FBIOS').isInAppBrowser).toBe(true);
    expect(detectMobileEnv('Mozilla/5.0 Chrome/131.0 Safari/537.36').isInAppBrowser).toBe(false);
  });

  it('5. iPhone UA를 iOS로 감지한다', () => {
    expect(detectMobileEnv('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)').isIOS).toBe(true);
    expect(detectMobileEnv('Mozilla/5.0 (Windows NT 10.0; Win64; x64)').isIOS).toBe(false);
  });

  it('6. 첫 H1 제목을 추출하고 금지문자·Windows 예약어를 정제한다', () => {
    expect(buildPdfFilename('# 12강: 운영체제/스케줄링?\n본문', '2col')).toBe('12강-운영체제-스케줄링-2col.pdf');
    expect(buildPdfFilename('# CON\n내용', 'outline')).toBe('doc-CON-outline.pdf');
  });

  it('7. macOS NFD 한글 제목을 NFC 완성형으로 정규화한다', () => {
    const nfdTitle = `# ${'한글'.normalize('NFD')}\n본문`;
    expect(buildPdfFilename(nfdTitle, 'report')).toBe('한글-report.pdf');
  });

  it('8. 빈 문서는 날짜 폴백 파일명을 생성한다', () => {
    expect(buildPdfFilename('   \n  ', '2col')).toMatch(/^repaginate-\d{8}-2col\.pdf$/);
  });

  it('8-1. 날짜 폴백은 UTC가 아닌 로컬 연월일을 쓴다 (R4)', () => {
    expect(localDateStamp(new Date(2026, 11, 20, 0, 30))).toBe('20261220');
    expect(localDateStamp(new Date(2026, 0, 5, 23, 59))).toBe('20260105');
    expect(buildPdfFilename('', '2col')).toContain(`repaginate-${localDateStamp()}-2col.pdf`);
  });

  it('8-2. 50자 절단이 이모지 서로게이트 페어를 반으로 자르지 않는다 (R4)', () => {
    const title = `# 가${'😀'.repeat(60)}\n본문`; // 코드 포인트 61개 · UTF-16으로는 1 + 120 = 121단위
    const filename = buildPdfFilename(title, '2col');
    expect(filename).toBe(`가${'😀'.repeat(49)}-2col.pdf`);
    expect(filename).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/); // 짝 없는 상위 서로게이트 없음
    expect(filename).not.toMatch(/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/); // 짝 없는 하위 서로게이트 없음
  });
});

describe('M2 #300 — 프리셋 단축키 판별 (112-클로드B R1)', () => {
  it('12. Alt+1/2/3은 macOS 특수문자 e.key와 무관하게 e.code Digit1~3으로 판별한다', () => {
    expect(presetFromAltDigitCode('Digit1')).toBe('2col');
    expect(presetFromAltDigitCode('Digit2')).toBe('outline');
    expect(presetFromAltDigitCode('Digit3')).toBe('report');
    expect(presetFromAltDigitCode('Digit4')).toBeNull();
    expect(presetFromAltDigitCode('Numpad1')).toBeNull();
    expect(presetFromAltDigitCode('¡')).toBeNull();
  });

  it('13. [P1] Windows AltGr(ctrlKey+altKey+Digit2) 입력 시 프리셋 전환 차단', () => {
    expect(presetFromAltKey({ altKey: true, ctrlKey: false, metaKey: false, code: 'Digit2' })).toBe('outline');
    expect(presetFromAltKey({ altKey: true, ctrlKey: true, metaKey: false, code: 'Digit2' })).toBeNull(); // AltGr 방어
    expect(presetFromAltKey({ altKey: true, ctrlKey: false, metaKey: true, code: 'Digit1' })).toBeNull();
    expect(presetFromAltKey({ altKey: false, ctrlKey: false, metaKey: false, code: 'Digit1' })).toBeNull();
  });
});

describe('M3 — P2 wipe 입력 경합 방지 가드', () => {
  it('14. [P2] wipe 핸들러는 await wipeAllLocalData() 전에 textarea.disabled = true·value = \'\' 를 적용하고 finally에서 복원한다', () => {
    const src = readFileSync(new URL('../../src/ui/app.ts', import.meta.url), 'utf8');
    const start = src.indexOf("wipeBtn.addEventListener('click'");
    expect(start).toBeGreaterThan(-1);
    const block = src.slice(start, src.indexOf('\n  });', start) + 5);
    const awaitIdx = block.indexOf('await wipeAllLocalData()');
    const disableIdx = block.indexOf('textarea.disabled = true');
    const clearIdx = block.indexOf("textarea.value = ''");
    expect(awaitIdx).toBeGreaterThan(-1);
    expect(disableIdx).toBeGreaterThan(-1);
    expect(disableIdx).toBeLessThan(awaitIdx);
    expect(clearIdx).toBeGreaterThan(-1);
    expect(clearIdx).toBeLessThan(awaitIdx);
    expect(block).toMatch(/finally\s*\{[\s\S]*textarea\.disabled\s*=\s*false/);
    expect(block).toMatch(/finally\s*\{[\s\S]*wipeBtn\.disabled\s*=\s*false/);
  });

  it('15. [LOW-2] wipe 실패 시 직전 본문을 복원하고 #337 문구로 에러 토스트를 띄운다', () => {
    const src = readFileSync(new URL('../../src/ui/app.ts', import.meta.url), 'utf8');
    const start = src.indexOf("wipeBtn.addEventListener('click'");
    expect(start).toBeGreaterThan(-1);
    const block = src.slice(start, src.indexOf('\n  });', start) + 5);
    expect(block).toMatch(/const previousText = textarea\.value/);
    const catchIdx = block.indexOf('} catch');
    const finallyIdx = block.indexOf('} finally');
    expect(catchIdx).toBeGreaterThan(-1);
    expect(finallyIdx).toBeGreaterThan(catchIdx);
    const catchBlock = block.slice(catchIdx, finallyIdx);
    expect(catchBlock).toMatch(/textarea\.value = previousText/);
    expect(catchBlock).toContain('로컬 기록 삭제에 실패해 기존 내용을 복원했습니다.');
  });
});

describe('M2 #300 — v0.1 무료 게이트(pro-modal) & 내장 샘플 3종 무결성', () => {
  it('9. v0.1 기본값은 ENABLE_PRO_UI=false로 Pro CTA를 비노출한다', () => {
    expectProSwitchIntact();
    // 0178: 결제 UI 분기만 본다 → 베타 스위치(3번째 인자)는 false로 명시
    expect(resolveFeatureGate(false, false, false)).toEqual({ isPro: false, showUpgradeCta: false });
    expect(resolveFeatureGate(true, false, false)).toEqual({ isPro: false, showUpgradeCta: false });
  });

  it('10. v0.2 플래그(enableProUi=true) 전환 시 Free/Pro 분기가 정상 동작한다', () => {
    expect(resolveFeatureGate(false, true, false)).toEqual({ isPro: false, showUpgradeCta: true });
    expect(resolveFeatureGate(true, true, false)).toEqual({ isPro: true, showUpgradeCta: false });
  });

  it('11. 내장 샘플 3종(2col·outline·report)이 모두 2 KB 이하이며 markdownToTypst를 무오류 통과한다', () => {
    expect(SAMPLE_DOCS.map((s) => s.id)).toEqual(['2col', 'outline', 'report']);
    for (const s of SAMPLE_DOCS) {
      expect(enc.encode(s.markdown).byteLength).toBeLessThan(2048);
      const typst = markdownToTypst(s.markdown);
      expect(typst.length).toBeGreaterThan(20);
      expect(typst.includes('\u0000')).toBe(false);
    }
  });
});
