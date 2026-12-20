import type { PresetId } from './rpage-io';

export type FunnelEvent =
  | 'page_view'
  | 'sample_load'
  | 'paste_input'
  | 'preset_change'
  | 'pdf_export_done'
  | 'rpage_save';

export type ByteBucket = '<4k' | '4k-16k' | '16k-64k';
export type MsBucket = '<300' | '300-1000' | '>1000';

export interface SafeProps {
  preset?: PresetId;
  byteBucket?: ByteBucket;
  msBucket?: MsBucket;
}

export interface AnalyticsPayload {
  ev: FunnelEvent;
  preset?: PresetId;
  byteBucket?: ByteBucket;
  msBucket?: MsBucket;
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

/** 허용 키 3종 외 모든 필드를 강제 제거해 Zero-PII 보장 */
export function buildSafePayload(ev: FunnelEvent, props?: SafeProps): AnalyticsPayload {
  const out: AnalyticsPayload = { ev };
  if (props?.preset === '2col' || props?.preset === 'outline' || props?.preset === 'report') {
    out.preset = props.preset;
  }
  if (props?.byteBucket === '<4k' || props?.byteBucket === '4k-16k' || props?.byteBucket === '16k-64k') {
    out.byteBucket = props.byteBucket;
  }
  if (props?.msBucket === '<300' || props?.msBucket === '300-1000' || props?.msBucket === '>1000') {
    out.msBucket = props.msBucket;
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
