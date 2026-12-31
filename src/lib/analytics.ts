import { VALID_PRESETS, type PresetId } from './rpage-io';
import type { SampleSlug } from '../data/samples';

export type FunnelEvent =
  | 'page_view'
  | 'sample_load'
  | 'paste_input'
  | 'preset_change'
  | 'pdf_export_done'
  | 'rpage_save'
  | 'pro_cta_click'
  | 'checkout_open';

export type ByteBucket = '<4k' | '4k-16k' | '16k-64k';
export type MsBucket = '<300' | '300-1000' | '>1000';
export type SampleVia = 'prefill' | 'button';

// 17-2 #331 + 180 P-A3 + 322 §2: ?src= 유입 채널 화이트리스트 7종(reddit·ext·obsidian 추가). 임의 문자열은 other로 정규화(PII·사용자 ID 원문 전송 금지).
export const SOURCE_CHANNELS = ['reels', 'dm', 'hn', 'reddit', 'direct', 'ext', 'obsidian'] as const;
export type SourceChannel = (typeof SOURCE_CHANNELS)[number] | 'other';
const ALLOWED_SOURCE_CHANNELS = new Set<string>(SOURCE_CHANNELS);
const ALLOWED_SAMPLE_SLUGS = new Set<string>(['cheatsheet', 'minutes', 'report']);

export interface SafeProps {
  preset?: PresetId;
  byteBucket?: ByteBucket;
  msBucket?: MsBucket;
  src?: SourceChannel;
  via?: SampleVia;
  sample?: SampleSlug;
}

export interface AnalyticsPayload {
  ev: FunnelEvent;
  preset?: PresetId;
  byteBucket?: ByteBucket;
  msBucket?: MsBucket;
  src?: SourceChannel;
  via?: SampleVia;
  sample?: SampleSlug;
}

export function normalizeSourceChannel(raw: string | null | undefined): SourceChannel {
  if (!raw) return 'direct';
  const value = raw.trim().toLowerCase();
  if (!value) return 'direct';
  return ALLOWED_SOURCE_CHANNELS.has(value) ? (value as SourceChannel) : 'other';
}

export function resolveSourceChannel(search = typeof location !== 'undefined' ? location.search : ''): SourceChannel {
  try {
    return normalizeSourceChannel(new URLSearchParams(search).get('src'));
  } catch {
    return 'direct';
  }
}

export function toByteBucket(bytes: number): ByteBucket {
  if (bytes < 4_096) return '<4k';
  if (bytes < 16_384) return '4k-16k';
  return '16k-64k';
}

export function toMsBucket(ms: number): MsBucket {
  if (ms < 300) return '<300';
  if (ms <= 1_000) return '300-1000';
  return '>1000';
}

/** 허용 키 외 모든 필드를 강제 제거해 Zero-PII 보장 */
export function buildSafePayload(ev: FunnelEvent, props?: SafeProps): AnalyticsPayload {
  const out: AnalyticsPayload = { ev };
  // 0079: functions/e.ts ALLOWED_PRESETS와 같은 6종 화이트리스트(VALID_PRESETS 정본)
  if (typeof props?.preset === 'string' && VALID_PRESETS.has(props.preset)) {
    out.preset = props.preset;
  }
  if (props?.byteBucket === '<4k' || props?.byteBucket === '4k-16k' || props?.byteBucket === '16k-64k') {
    out.byteBucket = props.byteBucket;
  }
  if (props?.msBucket === '<300' || props?.msBucket === '300-1000' || props?.msBucket === '>1000') {
    out.msBucket = props.msBucket;
  }
  if (props?.src) {
    out.src = normalizeSourceChannel(props.src);
  }
  if (props?.via === 'prefill' || props?.via === 'button') {
    out.via = props.via;
  }
  if (typeof props?.sample === 'string' && ALLOWED_SAMPLE_SLUGS.has(props.sample)) {
    out.sample = props.sample as SampleSlug;
  }
  return out;
}

export function trackEvent(
  ev: FunnelEvent,
  props?: SafeProps,
  endpoint = (import.meta as { env?: Record<string, string> }).env?.VITE_ANALYTICS_ENDPOINT ?? '',
): boolean {
  if (!endpoint) return false;
  if (typeof navigator !== 'undefined' && navigator.doNotTrack === '1') return false;
  try {
    const body = JSON.stringify(buildSafePayload(ev, props));
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      return navigator.sendBeacon(endpoint, new Blob([body], { type: 'text/plain;charset=UTF-8' }));
    }
    return false;
  } catch {
    return false;
  }
}
