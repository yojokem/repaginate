import { describe, it, expect } from 'vitest';
import { markdownToTypst, MAX_INPUT_BYTES } from '../../src/core/transpile';
import { SAMPLE_DOCS } from '../../src/data/samples';
import { buildPdfFilename, detectMobileEnv } from '../../src/lib/mobile-env';
import { ENABLE_PRO_UI, resolveFeatureGate } from '../../src/ui/pro-modal';
import { truncateToUtf8Bytes } from '../../src/ui/app';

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
});

describe('M2 #300 — v0.1 무료 게이트(pro-modal) & 내장 샘플 3종 무결성', () => {
  it('9. v0.1 기본값은 ENABLE_PRO_UI=false로 Pro CTA를 비노출한다', () => {
    expect(ENABLE_PRO_UI).toBe(false);
    expect(resolveFeatureGate(false)).toEqual({ isPro: false, showUpgradeCta: false });
    expect(resolveFeatureGate(true)).toEqual({ isPro: false, showUpgradeCta: false });
  });

  it('10. v0.2 플래그(enableProUi=true) 전환 시 Free/Pro 분기가 정상 동작한다', () => {
    expect(resolveFeatureGate(false, true)).toEqual({ isPro: false, showUpgradeCta: true });
    expect(resolveFeatureGate(true, true)).toEqual({ isPro: true, showUpgradeCta: false });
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
