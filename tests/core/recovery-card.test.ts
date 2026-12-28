import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  buildRecoveryCardTypst,
  canShowRecoveryCardUi,
  ENABLE_RECOVERY_CARD_UI,
  normalizeRecoveryKey,
  RECOVERY_CARD_DUMMY_KEY,
  RECOVERY_CARD_FOOTER_MARK,
  RECOVERY_CARD_MARGIN_MM,
  RECOVERY_CARD_MAX_KEY_LEN,
  RECOVERY_CARD_MONO_FONT,
  resolveRecoveryKeyFontSizePt,
} from '../../src/core/recovery-card';
import { PRESET_FONTS } from '../../src/templates/presets';

describe('420 #4 · 435-Muse · 427 SSOT · 440-클로드B: src/core/recovery-card.ts 순수 모듈 검증', () => {
  it('1. [420 #4 게이트] 기본 OFF · Pro 전용 · iOS/인앱 WebView 숨김 원칙을 엄격히 강제한다', () => {
    expect(ENABLE_RECOVERY_CARD_UI).toBe(false);

    const desktop = { isIOS: false, isInAppBrowser: false };
    const ios = { isIOS: true, isInAppBrowser: false };
    const inApp = { isIOS: false, isInAppBrowser: true };

    expect(canShowRecoveryCardUi({ isPro: true, env: desktop })).toBe(false);
    expect(canShowRecoveryCardUi({ isPro: false, env: desktop, enableUi: true })).toBe(false);
    expect(canShowRecoveryCardUi({ isPro: true, env: ios, enableUi: true })).toBe(false);
    expect(canShowRecoveryCardUi({ isPro: true, env: inApp, enableUi: true })).toBe(false);
    expect(canShowRecoveryCardUi({ isPro: true, env: desktop, enableUi: true })).toBe(true);
  });

  it('2. [435-Muse · MED-440-1·2 · LOW-440-4] dummy 모드 여백·순서·고정폭·U+25A1 체크 3항·EN 단일 하단 표기 충족', () => {
    const res = buildRecoveryCardTypst({ mode: 'dummy' });
    expect(res.mode).toBe('dummy');
    expect(res.typst).toContain(`margin: ${RECOVERY_CARD_MARGIN_MM}mm`);
    expect(res.typst).toContain('시안 · 미출시 · 더미 키(실제 키 아님)');
    expect(res.typst).toContain(RECOVERY_CARD_DUMMY_KEY);
    expect(res.typst).toContain(`"${RECOVERY_CARD_MONO_FONT}"`);
    expect(res.typst).toContain('기기에서만 생성 · 서버 미보관 / 분실 시 복구 불가');
    expect(res.typst).toContain(RECOVERY_CARD_FOOTER_MARK);

    // MED-440-1: 마크업 목록(- "...") 따옴표 노출 0
    expect(res.typst).not.toMatch(/^\s*-\s+"/m);
    // MED-440-2: U+2610(☐) 미사용 · U+25A1(□) 3항 사용
    expect(res.typst).not.toContain('\u2610');
    expect((res.typst.match(/\u25A1/g) ?? []).length).toBe(3);

    // 435-Muse 순서 검증: 워드마크 → 배너 → 더미 키 → 체크 → 메모 → 고지
    const idxWordmark = res.typst.indexOf('"Repaginate"');
    const idxBanner = res.typst.indexOf('시안 · 미출시');
    const idxKey = res.typst.indexOf(RECOVERY_CARD_DUMMY_KEY);
    const idxCheck = res.typst.indexOf('보관 확인 체크리스트');
    const idxMemo = res.typst.indexOf('보관 메모');
    const idxNotice = res.typst.indexOf('기기에서만 생성');
    expect(idxWordmark).toBeGreaterThan(-1);
    expect(idxBanner).toBeGreaterThan(idxWordmark);
    expect(idxKey).toBeGreaterThan(idxBanner);
    expect(idxCheck).toBeGreaterThan(idxKey);
    expect(idxMemo).toBeGreaterThan(idxCheck);
    expect(idxNotice).toBeGreaterThan(idxMemo);
  });

  it('3. [live 모드 · LOW-440-5] 더미 배너 제거 · 하단 표기 제거(Pro) · 하이픈 재그룹 정규화 · Typst 주입 차단', () => {
    expect(normalizeRecoveryKey('abcd1234efgh5678')).toBe('ABCD-1234-EFGH-5678');
    // LOW-440-5: 앞뒤·연속 하이픈도 제거 후 4자 그룹으로 통일
    expect(normalizeRecoveryKey('-abcd--efgh-ijkl-')).toBe('ABCD-EFGH-IJKL');

    const res = buildRecoveryCardTypst({
      mode: 'live',
      recoveryKey: 'rpag9k2m7x4q8n1v',
      issuedDate: '2027-01-19 " #eval(1)',
    });
    expect(res.mode).toBe('live');
    expect(res.typst).not.toContain('시안 · 미출시');
    expect(res.typst).toContain('footer: none');
    expect(res.typst).toContain('RPAG-9K2M-7X4Q-8N1V');
    expect(res.typst).toContain('\\" #eval(1)');

    // 비정상·짧은·하이픈만·제어문자 포함 키 거부
    expect(() => normalizeRecoveryKey('short')).toThrow('SYNTAX_PARSE_ERROR');
    expect(() => normalizeRecoveryKey('------------')).toThrow('SYNTAX_PARSE_ERROR');
    expect(() => normalizeRecoveryKey('ABCD-1234-!@#$-5678')).toThrow('SYNTAX_PARSE_ERROR');
  });

  it('4. [427-클로드 SSOT · LOW-440-6 · 보안] 주장금지 단어·엠대시·네트워크/저장소 호출 0건 및 골든 픽스처 동기화', () => {
    const src = readFileSync(new URL('../../src/core/recovery-card.ts', import.meta.url), 'utf8');
    const testSrc = readFileSync(new URL('./recovery-card.test.ts', import.meta.url), 'utf8');
    const fixture = readFileSync(
      new URL('../golden/typst/0018-recovery-card-dummy.typ', import.meta.url),
      'utf8',
    );
    const dummy = buildRecoveryCardTypst({ mode: 'dummy' }).typst;

    expect(src).not.toMatch(/\bE2EE\b|잠금 프리셋|앱스토어|100%\s*(로컬|local|보장)|\u2014/i);
    expect(testSrc).not.toMatch(/\u2014/);
    expect(src).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|sendBeacon|localStorage|indexedDB|sessionStorage/);
    expect(dummy).not.toMatch(/\bE2EE\b|https?:\/\/|src=|\u2014|100%\s*(로컬|local|보장)/i);
    expect(fixture).toBe(dummy);
  });

  it('5. [LOW-447-1·2 · LOW-455-1·2] 실정규화 경계 길이(34/36/79/81/159) 단계 축소 · maxkey 픽스처 동기화 · 모노폰트 정본 대조', () => {
    // LOW-447-2: PRESET_FONTS.mono('RepaginateMono')는 번들 파일 미존재 → DejaVu Sans Mono 명시 유지
    expect(PRESET_FONTS.mono).toBe('RepaginateMono');
    expect(RECOVERY_CARD_MONO_FONT).toBe('DejaVu Sans Mono');

    // LOW-455-1·2: 정규화 결과로 실제 생성되는 경계 길이로 검증 (raw 28→34, 29→36, 64→79, 65→81, 128→159)
    const len28 = normalizeRecoveryKey('A'.repeat(28)).length;
    const len29 = normalizeRecoveryKey('A'.repeat(29)).length;
    const len64 = normalizeRecoveryKey('A'.repeat(64)).length;
    const len65 = normalizeRecoveryKey('A'.repeat(65)).length;
    expect(len28).toBe(34);
    expect(len29).toBe(36);
    expect(len64).toBe(79);
    expect(len65).toBe(81);

    expect(resolveRecoveryKeyFontSizePt(RECOVERY_CARD_DUMMY_KEY.length)).toBe(18);
    expect(resolveRecoveryKeyFontSizePt(len28)).toBe(18);
    expect(resolveRecoveryKeyFontSizePt(len29)).toBe(14);
    expect(resolveRecoveryKeyFontSizePt(len64)).toBe(14);
    expect(resolveRecoveryKeyFontSizePt(len65)).toBe(11.5);
    expect(resolveRecoveryKeyFontSizePt(159)).toBe(11.5);

    const maxRawKey = 'A1B2C3D4'.repeat(16);
    expect(maxRawKey.length).toBe(RECOVERY_CARD_MAX_KEY_LEN);
    const normalized = normalizeRecoveryKey(maxRawKey);
    expect(normalized.length).toBe(159);

    const liveMax = buildRecoveryCardTypst({
      mode: 'live',
      recoveryKey: maxRawKey,
      issuedDate: '2027-01-19',
    });
    expect(liveMax.typst).toContain('size: 11.5pt,');
    expect(liveMax.typst).toContain(normalized);
    expect(liveMax.typst).toContain('footer: none');
    expect(liveMax.typst).not.toContain('시안 · 미출시');

    // 최대 길이 초과(129자) 거부
    expect(() => normalizeRecoveryKey(`${maxRawKey}Z`)).toThrow('SYNTAX_PARSE_ERROR');

    // 골든 실조판 재현용 maxkey 픽스처 동기화
    const maxFixture = readFileSync(
      new URL('../golden/typst/0018-recovery-card-maxkey.typ', import.meta.url),
      'utf8',
    );
    expect(maxFixture).toBe(liveMax.typst);
  });
});
