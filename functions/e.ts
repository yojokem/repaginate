// Cloudflare Pages Function — POST /e (Same-Origin Cookieless Zero-PII Funnel)
// 17-2 #312 정본 + #331 + 180 P-A3 유입 src 7종(reels·dm·hn·reddit·direct·ext·obsidian, 임의 문자열은 other · 322 §2) 및 sample_load 속성(via·sample) 정합.
const ALLOWED_EVENTS = new Set([
  'page_view',
  'sample_load',
  'paste_input',
  'preset_change',
  'pdf_export_done',
  'rpage_save',
  'pro_cta_click',
  'checkout_open',
]);
// 0079 · LOW-807-1: src/lib/rpage-io.ts VALID_PRESETS와 같은 6종(내부 id만). 빠지면 Pro 판형 이벤트의 preset이 빈 값으로 남는다.
const ALLOWED_PRESETS = new Set(['2col', 'outline', 'report', 'academic', 'book', 'handout']);
const ALLOWED_BYTES = new Set(['<4k', '4k-16k', '16k-64k']);
const ALLOWED_MS = new Set(['<300', '300-1000', '>1000']);
// #331 + 180 P-A3 + 322 §2: ?src= 유입 채널 고정 화이트리스트 7종(ext·obsidian 추가). 임의 문자열(이메일·ID 등 PII 포함)은 other로 정규화해 원문 기록 0.
const ALLOWED_SRC = new Set(['reels', 'dm', 'hn', 'reddit', 'direct', 'ext', 'obsidian']);
const ALLOWED_VIA = new Set(['prefill', 'button']);
const ALLOWED_SAMPLE = new Set(['cheatsheet', 'minutes', 'report']);

interface AnalyticsEngineDataset {
  writeDataPoint(point: { blobs?: string[]; indexes?: string[] }): void;
}
export interface Env {
  FUNNEL_AE?: AnalyticsEngineDataset; // 선택 바인딩 (무료 티어)
  E_ALLOWED_ORIGINS?: string; // 선택. 미리보기 출처 추가용(쉼표 구분, 예: https://repaginate.pages.dev). 와일드카드 없음.
}

// 0179 (MED-1222-3): 집계 오염 방지. 거절해도 응답은 같은 204라 차단 여부가 드러나지 않는다. 헤더 값은 비교만 하고 저장 0.
const PROD_ORIGIN = 'https://repaginate.app';
const MAX_BODY_BYTES = 256;

function isAllowedOrigin(req: Request, extra = ''): boolean {
  const origin = req.headers.get('Origin');
  if (origin === null) return req.headers.get('Sec-Fetch-Site') === 'same-origin';
  if (origin === PROD_ORIGIN) return true;
  return extra.split(',').some((o) => o.trim() !== '' && o.trim() === origin);
}

/** 상한을 넘으면 null. Content-Length가 크면 본문을 열지 않고, 길이 헤더가 없거나 거짓이면 상한을 넘는 즉시 읽기를 멈춘다. */
async function readCapped(req: Request): Promise<string | null> {
  if (Number(req.headers.get('Content-Length') ?? 0) > MAX_BODY_BYTES) return null;
  if (!req.body) return '';
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

export const onRequestPost = async (ctx: { request: Request; env: Env }): Promise<Response> => {
  const noContent = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  try {
    if (!isAllowedOrigin(ctx.request, ctx.env.E_ALLOWED_ORIGINS)) return noContent();
    // LOW-678-2: 256은 바이트 상한(UTF-16 길이가 아님). 허용값은 전부 ASCII라 정상 페이로드 영향 0.
    const raw = await readCapped(ctx.request);
    if (!raw) return noContent();
    const data = JSON.parse(raw) as Record<string, unknown>;
    const ev = typeof data.ev === 'string' && ALLOWED_EVENTS.has(data.ev) ? data.ev : null;
    if (!ev) return noContent();

    const preset = typeof data.preset === 'string' && ALLOWED_PRESETS.has(data.preset) ? data.preset : '';
    const byteBucket = typeof data.byteBucket === 'string' && ALLOWED_BYTES.has(data.byteBucket) ? data.byteBucket : '';
    const msBucket = typeof data.msBucket === 'string' && ALLOWED_MS.has(data.msBucket) ? data.msBucket : '';
    const rawSrc = typeof data.src === 'string' ? data.src.trim().toLowerCase() : '';
    const src = rawSrc === '' ? 'direct' : ALLOWED_SRC.has(rawSrc) ? rawSrc : 'other';
    const via = typeof data.via === 'string' && ALLOWED_VIA.has(data.via) ? data.via : '';
    const sample = typeof data.sample === 'string' && ALLOWED_SAMPLE.has(data.sample) ? data.sample : '';

    // IP·UA·쿠키 미수집 — 허용 필드만 집계 (via·sample 미포함 이벤트는 기존 5-튜플 유지)
    if (ctx.env.FUNNEL_AE) {
      const blobs = via || sample ? [ev, preset, byteBucket, msBucket, src, via, sample] : [ev, preset, byteBucket, msBucket, src];
      ctx.env.FUNNEL_AE.writeDataPoint({
        blobs,
        indexes: [ev],
      });
    }
    return noContent();
  } catch {
    return noContent();
  }
};
