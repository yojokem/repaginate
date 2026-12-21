// Cloudflare Pages Function — POST /e (Same-Origin Cookieless Zero-PII Funnel)
// 17-2 #312 정본 + #331 유입 src 4종 화이트리스트(reels·dm·hn·direct, 임의 문자열은 other) 정합.
const ALLOWED_EVENTS = new Set([
  'page_view',
  'sample_load',
  'paste_input',
  'preset_change',
  'pdf_export_done',
  'rpage_save',
]);
const ALLOWED_PRESETS = new Set(['2col', 'outline', 'report']);
const ALLOWED_BYTES = new Set(['<4k', '4k-16k', '16k-64k']);
const ALLOWED_MS = new Set(['<300', '300-1000', '>1000']);
// #331: ?src= 유입 채널 고정 화이트리스트 4종. 임의 문자열(이메일·ID 등 PII 포함)은 other로 정규화해 원문 기록 0.
const ALLOWED_SRC = new Set(['reels', 'dm', 'hn', 'direct']);

interface AnalyticsEngineDataset {
  writeDataPoint(point: { blobs?: string[]; indexes?: string[] }): void;
}
export interface Env {
  FUNNEL_AE?: AnalyticsEngineDataset; // 선택 바인딩 (무료 티어)
}

export const onRequestPost = async (ctx: { request: Request; env: Env }): Promise<Response> => {
  const noContent = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  try {
    const raw = await ctx.request.text();
    if (!raw || raw.length > 256) return noContent();
    const data = JSON.parse(raw) as Record<string, unknown>;
    const ev = typeof data.ev === 'string' && ALLOWED_EVENTS.has(data.ev) ? data.ev : null;
    if (!ev) return noContent();

    const preset = typeof data.preset === 'string' && ALLOWED_PRESETS.has(data.preset) ? data.preset : '';
    const byteBucket = typeof data.byteBucket === 'string' && ALLOWED_BYTES.has(data.byteBucket) ? data.byteBucket : '';
    const msBucket = typeof data.msBucket === 'string' && ALLOWED_MS.has(data.msBucket) ? data.msBucket : '';
    const rawSrc = typeof data.src === 'string' ? data.src.trim().toLowerCase() : '';
    const src = rawSrc === '' ? 'direct' : ALLOWED_SRC.has(rawSrc) ? rawSrc : 'other';

    // IP·UA·쿠키 미수집 — 허용 필드(이벤트·프리셋·바이트·시간·유입채널)만 집계
    if (ctx.env.FUNNEL_AE) {
      ctx.env.FUNNEL_AE.writeDataPoint({
        blobs: [ev, preset, byteBucket, msBucket, src],
        indexes: [ev],
      });
    }
    return noContent();
  } catch {
    return noContent();
  }
};
