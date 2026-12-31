import { findSampleBySlug, SAMPLE_SLUGS, type SampleDoc, type SampleSlug } from '../data/samples';
import { normalizeSourceChannel, type SourceChannel } from './analytics';
import type { PresetId } from './rpage-io';

// 0079 · LOW-807-1: URL 프리필은 무료 3종만 유지한다(?preset=academic 등으로 Pro 판형에 들어오는 경로 0). VALID_PRESETS 6종과 의도적으로 다르다.
const ALLOWED_PRESETS = new Set<string>(['2col', 'outline', 'report']);
const ALLOWED_SAMPLES = new Set<string>(SAMPLE_SLUGS);

export interface PrefillParams {
  sample: SampleSlug | null;
  preset: PresetId | null;
  src: SourceChannel;
  /** Polar Success URL(?checkout_id=...) 감지 여부만 불리언으로 반환 (ID 원문 미노출 · 187 §3) */
  hasCheckoutId: boolean;
}

export interface PrefillResolution {
  sampleDoc: SampleDoc | null;
  preset: PresetId | null;
  src: SourceChannel;
  hasCheckoutId: boolean;
}

/**
 * 180-Muse M-4 P-A1 · 163 §3-2 · 161 F-2:
 * preset · sample(화이트리스트 ID만) · src 단일 파라미터만 파싱한다.
 * 본문 텍스트(text/body/markdown/content 등) 및 UTM 파라미터는 의도적으로 무시한다.
 */
export function parsePrefillParams(search: string): PrefillParams {
  try {
    const params = new URLSearchParams(search);
    const rawSample = params.get('sample')?.trim().toLowerCase() ?? '';
    const rawPreset = params.get('preset')?.trim().toLowerCase() ?? '';
    const sample = ALLOWED_SAMPLES.has(rawSample) ? (rawSample as SampleSlug) : null;
    const preset = ALLOWED_PRESETS.has(rawPreset) ? (rawPreset as PresetId) : null;
    const src = normalizeSourceChannel(params.get('src'));
    const hasCheckoutId = Boolean(params.get('checkout_id')?.trim());
    return { sample, preset, src, hasCheckoutId };
  } catch {
    return { sample: null, preset: null, src: 'direct', hasCheckoutId: false };
  }
}

export function resolvePrefillTarget(search: string): PrefillResolution {
  const parsed = parsePrefillParams(search);
  const sampleDoc = parsed.sample ? (findSampleBySlug(parsed.sample) ?? null) : null;
  const preset = parsed.preset ?? sampleDoc?.id ?? null;
  return {
    sampleDoc,
    preset,
    src: parsed.src,
    hasCheckoutId: parsed.hasCheckoutId,
  };
}

/**
 * 186 B-2 · 187 §3: checkout_id가 URL/Referrer/브라우저 히스토리에 남지 않도록 제거한다.
 * preset·sample·src 쿼리는 그대로 보존한다(F-2).
 */
export function stripCheckoutIdFromUrl(href: string): string | null {
  try {
    const url = new URL(href);
    if (!url.searchParams.has('checkout_id')) return null;
    url.searchParams.delete('checkout_id');
    const qs = url.searchParams.toString();
    return `${url.pathname}${qs ? `?${qs}` : ''}${url.hash}`;
  } catch {
    return null;
  }
}
