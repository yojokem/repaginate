/**
 * LOW-468-4 (497 §4-1 ②, 498-Muse 1안): 동기화 API 429 3종 클라이언트 문구 매핑.
 * v0.1에는 sync 노출 경로 0 (489 Q2). v0.2 동기화 UI가 이 모듈만 호출한다.
 * 서버 코드(feat/sync-hono http.ts): rate_limited · doc_quota · global_quota(Retry-After 3600).
 */
export type Sync429Code = 'rate_limited' | 'doc_quota' | 'global_quota';
export type Lang = 'ko' | 'en';

export interface Sync429Copy {
  code: Sync429Code;
  title: string;
  action: string;
  recovery: 'WAIT_RETRY' | 'DELETE_OR_EXPORT_RPAGE' | 'WAIT_RETRY_OR_EXPORT_RPAGE';
}

const WAIT = '{wait}';

const CATALOG: Record<Sync429Code, { ko: { title: string; action: string }; en: { title: string; action: string }; recovery: Sync429Copy['recovery'] }> = {
  rate_limited: {
    ko: { title: `요청이 잠시 몰렸어요. ${WAIT} 뒤에 다시 시도해 주세요.`, action: '원문은 이 기기에 그대로 있어요.' },
    en: { title: `Too many requests just now. Try again in ${WAIT}.`, action: 'Your text is still on this device.' },
    recovery: 'WAIT_RETRY',
  },
  doc_quota: {
    ko: { title: '저장할 수 있는 문서 수에 닿았어요.', action: '안 쓰는 문서를 지우거나, .rpage로 내보내 보관해 주세요.' },
    en: { title: "You've reached the document limit.", action: 'Delete a document you no longer need, or export it as .rpage to keep it.' },
    recovery: 'DELETE_OR_EXPORT_RPAGE',
  },
  global_quota: {
    ko: { title: `지금은 동기화가 잠시 쉬고 있어요. ${WAIT} 뒤에 다시 시도해 주세요.`, action: '원문은 이 기기에 그대로 있어요. .rpage로 내보내 보관할 수도 있어요.' },
    en: { title: `Sync is taking a short break. Try again in ${WAIT}.`, action: 'Your text is still on this device. You can also export it as .rpage.' },
    recovery: 'WAIT_RETRY_OR_EXPORT_RPAGE',
  },
};

/** Retry-After(delta-seconds)만 해석. 없음·음수·비정수·HTTP-date는 null(→ "잠시" 폴백). */
export function parseRetryAfter(h: string | null | undefined): number | null {
  if (h == null) return null;
  const t = h.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return Number.isSafeInteger(n) ? n : null;
}

/** 498 §2: 60초 미만 "잠시", 60~3599초 올림 분, 3600초 이상 올림 시간. */
export function formatWait(sec: number | null, lang: Lang): string {
  if (sec == null || sec < 60) return lang === 'ko' ? '잠시' : 'a moment';
  if (sec < 3600) {
    const m = Math.ceil(sec / 60);
    return lang === 'ko' ? `${m}분` : `${m} min`;
  }
  const h = Math.ceil(sec / 3600);
  return lang === 'ko' ? `${h}시간` : `${h} h`;
}

/** 429 응답 본문 error 값 → 문구. 미분류 429는 rate_limited로 폴백(내부 사정 노출 0). */
export function map429(errorCode: unknown, retryAfter: string | null | undefined, lang: Lang): Sync429Copy {
  const code: Sync429Code = errorCode === 'doc_quota' || errorCode === 'global_quota' ? errorCode : 'rate_limited';
  const spec = CATALOG[code];
  const wait = formatWait(parseRetryAfter(retryAfter), lang);
  return { code, title: spec[lang].title.replace(WAIT, wait), action: spec[lang].action, recovery: spec.recovery };
}

/** fetch Response 편의 래퍼: 429가 아니면 null. 본문 파싱 실패도 rate_limited 폴백. */
export async function mapSyncResponse(res: Pick<Response, 'status' | 'headers' | 'json'>, lang: Lang): Promise<Sync429Copy | null> {
  if (res.status !== 429) return null;
  let code: unknown;
  try { code = ((await res.json()) as { error?: unknown } | null)?.error; } catch { code = undefined; }
  return map429(code, res.headers.get('Retry-After'), lang);
}
