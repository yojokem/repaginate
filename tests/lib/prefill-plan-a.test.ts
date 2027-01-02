import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { parsePrefillParams, resolvePrefillTarget, stripCheckoutIdFromUrl } from '../../src/lib/prefill';
import { buildSafePayload, normalizeSourceChannel } from '../../src/lib/analytics';
import {
  buildInAppGuidance,
  copyShareableUrl,
  detectMobileEnv,
  exportPdfWithFallback,
} from '../../src/lib/mobile-env';
import { POLAR_PRO_CHECKOUT_URL, PRO_MODAL_COPY, resolveLicenseFeedback } from '../../src/ui/pro-modal';
import { onRequestPost } from '../../functions/e';

describe('Plan A P-A1 — sample prefill query parsing & Zero-PII F-2', () => {
  it('1. 3종 샘플 프리필 링크(cheatsheet·minutes·report)와 preset·src를 정확히 해석한다', () => {
    const c = resolvePrefillTarget('?preset=2col&sample=cheatsheet&src=reels');
    expect(c.sampleDoc?.slug).toBe('cheatsheet');
    expect(c.preset).toBe('2col');
    expect(c.src).toBe('reels');

    const m = resolvePrefillTarget('?preset=2col&sample=minutes&src=reels');
    expect(m.sampleDoc?.slug).toBe('minutes');
    expect(m.preset).toBe('2col');
    expect(m.src).toBe('reels');

    const r = resolvePrefillTarget('?preset=report&sample=report&src=dm');
    expect(r.sampleDoc?.slug).toBe('report');
    expect(r.preset).toBe('report');
    expect(r.src).toBe('dm');
  });

  it('2. 화이트리스트 외 sample·본문 텍스트(text/body/markdown)·UTM은 무시한다 (F-2 Zero-PII)', () => {
    const parsed = parsePrefillParams('?sample=evil&preset=unknown&text=비밀본문&markdown=#secret&utm_source=ig&src=reddit');
    expect(parsed.sample).toBeNull();
    expect(parsed.preset).toBeNull();
    expect(parsed.src).toBe('reddit');
    expect(parsed.hasCheckoutId).toBe(false);
  });

  it('3. checkout_id는 불리언만 감지하고 URL에서 제거하되 preset·sample·src는 보존한다 (186 B-2 · 187 §3)', () => {
    const parsed = parsePrefillParams('?checkout_id=chk_secret_123&preset=2col&sample=cheatsheet&src=reels');
    expect(parsed.hasCheckoutId).toBe(true);
    const cleaned = stripCheckoutIdFromUrl(
      'https://repaginate.app/?checkout_id=chk_secret_123&preset=2col&sample=cheatsheet&src=reels',
    );
    expect(cleaned).toBe('/?preset=2col&sample=cheatsheet&src=reels');
    expect(cleaned).not.toContain('checkout_id');
  });
});

describe('Plan A P-A2 — in-app guidance, URL copy & 3-tier PDF fallback', () => {
  it('4. 앱별 인앱 브라우저 감지 및 맞춤 안내 문구를 반환한다', () => {
    const kakao = detectMobileEnv('Mozilla/5.0 (iPhone) KAKAOTALK 10.0');
    expect(kakao.isInAppBrowser).toBe(true);
    expect(kakao.inAppName).toBe('kakaotalk');
    expect(buildInAppGuidance(kakao)).toContain('카카오톡');

    const ig = detectMobileEnv('Mozilla/5.0 (Android 14) Instagram 300.0');
    expect(ig.isInAppBrowser).toBe(true);
    expect(ig.inAppName).toBe('instagram');
    expect(ig.isAndroid).toBe(true);
    expect(buildInAppGuidance(ig)).toContain('인스타그램');
  });

  it('5. copyShareableUrl은 checkout_id를 제거한 URL만 클립보드에 복사한다', async () => {
    let copied = '';
    const ok = await copyShareableUrl(
      'https://repaginate.app/?checkout_id=chk_999&preset=2col&sample=minutes&src=reels',
      {
        writeText: async (text) => {
          copied = text;
        },
      },
    );
    expect(ok).toBe(true);
    expect(copied).toBe('https://repaginate.app/?preset=2col&sample=minutes&src=reels');
  });

  it('6. 3단 PDF 저장 폴백: (1) canShare({files}) → (2) iOS window_open → (3) download', async () => {
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    const kakaoIos = detectMobileEnv('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) KAKAOTALK');
    const shared: Array<{ title?: string }> = [];

    const out1 = await exportPdfWithFallback(bytes, 'test.pdf', kakaoIos, {
      nav: {
        canShare: () => true,
        share: async (data) => {
          shared.push({ title: data.title });
        },
      },
    });
    expect(out1).toBe('web_share');
    expect(shared).toHaveLength(1);

    let openedUrl = '';
    const out2 = await exportPdfWithFallback(bytes, 'test.pdf', kakaoIos, {
      nav: { canShare: () => false, share: async () => {} },
      openWindow: (url) => {
        openedUrl = url;
      },
    });
    expect(out2).toBe('window_open');
    expect(openedUrl.startsWith('blob:')).toBe(true);

    const desktop = detectMobileEnv('Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0');
    let downloadedName = '';
    const out3 = await exportPdfWithFallback(bytes, 'doc.pdf', desktop, {
      downloadLink: (_url, name) => {
        downloadedName = name;
      },
    });
    expect(out3).toBe('download');
    expect(downloadedName).toBe('doc.pdf');
  });
});

describe('Plan A P-A3 & P-A4 — analytics reddit/prefill & Pro $29 SSOT', () => {
  it('7. analytics.ts 및 /e 함수가 reddit·pro_cta_click·checkout_open·via/sample을 Zero-PII로 처리한다', async () => {
    expect(normalizeSourceChannel('reddit')).toBe('reddit');
    const payload = buildSafePayload('sample_load', {
      preset: '2col',
      via: 'prefill',
      sample: 'cheatsheet',
      src: 'reddit',
    });
    expect(payload).toEqual({
      ev: 'sample_load',
      preset: '2col',
      src: 'reddit',
      via: 'prefill',
      sample: 'cheatsheet',
    });

    const writeDataPoint = vi.fn();
    const res = await onRequestPost({
      request: new Request('https://repaginate.app/e', {
        method: 'POST',
        headers: { Origin: 'https://repaginate.app' },
        body: JSON.stringify(payload),
      }),
      env: { FUNNEL_AE: { writeDataPoint } },
    });
    expect(res.status).toBe(204);
    expect(writeDataPoint).toHaveBeenCalledWith({
      blobs: ['sample_load', '2col', '', '', 'reddit', 'prefill', 'cheatsheet'],
      indexes: ['sample_load'],
    });
  });

  it('8. Pro 모달 SSOT: $29 단일가 · Checkout Link 정본 · 금지 문구(100%·$25·Pro 프리셋) 0건', () => {
    expect(POLAR_PRO_CHECKOUT_URL).toBe(
      'https://buy.polar.sh/polar_cl_Fy1x0v2HFUqcDZt5hXCX2l3ZCofaiOXmN5RTD1YMASH',
    );
    const allCopy = [
      PRO_MODAL_COPY.ko.title,
      PRO_MODAL_COPY.ko.cta,
      ...PRO_MODAL_COPY.ko.bullets,
      PRO_MODAL_COPY.en.title,
      PRO_MODAL_COPY.en.cta,
      ...PRO_MODAL_COPY.en.bullets,
    ].join('\n');
    expect(allCopy).toContain('$29');
    expect(allCopy).not.toMatch(/\$25|100%|Pro 프리셋|Pro presets/i);
  });

  it('9. index.html · public/terms.html 정적 대조 (186 B-4 · 187 §1·§5 · 235 C-1 · 237 §3)', () => {
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    expect(html).not.toContain('—');
    expect(html).not.toContain('1초 만에');
    expect(html).not.toContain('100%');
    expect(html).not.toMatch(/\bclean\b/i);
    expect(html).toContain('content="#FAFAFA" media="(prefers-color-scheme: light)"');
    expect(html).toContain('content="#111113" media="(prefers-color-scheme: dark)"');
    expect(html).toContain('Your text is processed in your browser and is not uploaded.');

    const terms = readFileSync(new URL('../../public/terms.html', import.meta.url), 'utf8');
    expect(terms).toContain('id="refund"');
    expect(terms).not.toMatch(/Pro 프리셋|Pro presets/i);
    expect(terms).not.toContain('100%');
  });

  it('10. [208 §3] 라이선스 검증 상태 안내 UX(missing_org_id 포함): 내부 변수명·금지어 노출 0, support@ 안내 포함', () => {
    const reasons = ['valid', 'empty', 'missing_org_id', 'invalid', 'network_error', 'schema_error'] as const;
    for (const locale of ['ko', 'en'] as const) {
      for (const reason of reasons) {
        const msg = resolveLicenseFeedback(reason, locale);
        expect(msg.length).toBeGreaterThan(10);
        expect(msg).not.toMatch(/VITE_POLAR|ORG_ID|100%|—|Pro 프리셋/i);
      }
      expect(resolveLicenseFeedback('missing_org_id', locale)).toContain('support@repaginate.app');
    }
    expect(resolveLicenseFeedback('network_error', 'ko')).toContain('이미 활성화했다면');
    expect(resolveLicenseFeedback('schema_error', 'ko')).toContain('이미 활성화했다면');
  });
});
