import { MAX_INPUT_BYTES } from '../core/transpile';

/**
 * 322 §2: 확장·런처 → 웹 본체 URL fragment 핸드오프 수신부 (순수 함수, app.ts 미연결).
 * 형식: https://repaginate.app/?src=ext#t=<base64url(UTF-8 원문)>
 * fragment는 HTTP 요청에 실리지 않으므로 서버 전송 0. 원문은 반환만 하고 기록·전송하지 않는다.
 */
export const HANDOFF_KEY = 't';
/** 65,536 B 원문의 base64url 길이(약 87 KiB) + 여유. 이보다 긴 fragment는 해독하지 않는다. */
export const MAX_HANDOFF_FRAGMENT_CHARS = 90_000;
/** fragment 안 어느 위치든 `t=` 키(키 시작 경계) — stripHandoffFromUrl의 startsWith 기준과 동일 */
const HANDOFF_KEY_RE = /(?:^|&)t=/;

export interface HandoffResult {
  /** 해독된 원문. 없거나 손상이면 null */
  text: string | null;
  /** 64 KiB 초과로 UTF-8 경계에서 잘랐는지 (기존 TRUNCATE_64K 안내와 같은 경로용) */
  truncated: boolean;
  /** LOW-379-1: t= 가 있으나 fragment가 MAX_HANDOFF_FRAGMENT_CHARS를 넘어 해독하지 않았음(무안내 방지용 신호). 정상이면 생략 */
  tooLarge?: true;
}

const ENCODER = new TextEncoder();

function truncateUtf8(input: string, maxBytes: number): { text: string; truncated: boolean } {
  if (ENCODER.encode(input).byteLength <= maxBytes) return { text: input, truncated: false };
  let bytes = 0;
  let out = '';
  for (const ch of input) {
    const len = ENCODER.encode(ch).byteLength;
    if (bytes + len > maxBytes) break;
    bytes += len;
    out += ch;
  }
  return { text: out, truncated: true };
}

function decodeBase64Url(value: string): string | null {
  if (!/^[A-Za-z0-9_-]*$/.test(value)) return null;
  const b64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  try {
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** location.hash(# 포함 또는 미포함)에서 t= 원문을 읽는다. 다른 키는 무시. */
export function parseHandoffFragment(hash: string): HandoffResult {
  const none: HandoffResult = { text: null, truncated: false };
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!raw) return none;
  if (raw.length > MAX_HANDOFF_FRAGMENT_CHARS) {
    // LOW-379-1: 원문은 읽지 않고 키 존재만 본다(해독 0).
    // LOW-386-1: stripHandoffFromUrl과 같은 기준(전체 키)으로 본다 — 9번째 이후 t= 무안내 방지.
    const hasKey = HANDOFF_KEY_RE.test(raw);
    return hasKey ? { text: null, truncated: false, tooLarge: true } : none;
  }
  let encoded: string | null = null;
  for (const part of raw.split('&')) {
    const eq = part.indexOf('=');
    if (eq > 0 && part.slice(0, eq) === HANDOFF_KEY) {
      encoded = part.slice(eq + 1);
      break;
    }
  }
  if (!encoded) return none;
  const decoded = decodeBase64Url(encoded);
  if (decoded === null || decoded === '') return none;
  return truncateUtf8(decoded, MAX_INPUT_BYTES);
}

/**
 * 원문이 히스토리·Referrer에 남지 않도록 fragment를 통째로 지운 경로를 돌려준다(history.replaceState용).
 * t= 가 없으면 null. 쿼리(?src= 등)는 보존한다.
 * LOW-379-2: t= 가 있으면 다른 fragment 키(#top 등)까지 전부 지운다 — 원문 잔존 0이 우선이므로 의도된 동작.
 */
export function stripHandoffFromUrl(href: string): string | null {
  try {
    const url = new URL(href);
    const raw = url.hash.slice(1);
    if (!raw.split('&').some((p) => p.startsWith(`${HANDOFF_KEY}=`))) return null;
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}

/** MED-379-1 ②: 공유·복사용 절대 URL에서 #t= fragment를 지운다. t= 가 없으면 입력 그대로. */
export function scrubHandoffHref(href: string): string {
  const path = stripHandoffFromUrl(href);
  if (path === null) return href;
  try {
    return `${new URL(href).origin}${path}`;
  } catch {
    return href;
  }
}
