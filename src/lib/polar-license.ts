/**
 * 151-클로드B P-B1 · 180-Muse M-4 P-A5 · 194-클로드B LOW-P1~P3 · 196-Gemini-Agent (Polar API 2026-10):
 * Polar License Keys /validate 단일 호출 검증 모듈.
 * - LOW-P3 · M-1: Customer Portal /validate 호출 시 organization_id(UUID) 필수 포함 + 선택 benefit_id · Polar-Version은 기본 미전송(Gate B OPTIONS 확인 후 opts.apiVersion 명시 시에만 전송).
 * - LOW-P1: 404/400만 접근 차단 확정. 429/408/5xx/네트워크 단절/422는 기존 유효 캐시 보존.
 * - LOW-P2: {active, checkedAt} TTL 만료 및 NaN/음수/미래 시각 손상 캐시 fail-safe 무효화.
 * - Rate Limit 방어(비인증 3 req/sec): 동일 요청 단일 in-flight 디듀프.
 * - 접두사(RPAG_ vs RPAG-) 클라이언트 사전 비교 금지 · Zero-PII(원문 키 localStorage/로그 저장 0).
 */

export const POLAR_VALIDATE_ENDPOINT = 'https://api.polar.sh/v1/customer-portal/license-keys/validate';
export const POLAR_API_VERSION = '2026-10';
export const LICENSE_CACHE_KEY = 'repaginate:pro_license_v1';
export const DEFAULT_LICENSE_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7일 fail-safe TTL
export const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000; // 5분 미래 시각 허용 오차

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type LicenseValidateReason =
  | 'valid'
  | 'empty'
  | 'missing_org_id'
  | 'invalid'
  | 'schema_error'
  | 'network_error';

export interface LicenseCacheRecord {
  active: boolean;
  checkedAt: number;
}

export interface LicenseValidationResult {
  ok: boolean;
  active: boolean;
  reason: LicenseValidateReason;
  keptCache: boolean;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

const inFlightValidations = new Map<string, Promise<LicenseValidationResult>>();

function getDefaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function getViteEnv(): Record<string, string | undefined> {
  return (import.meta as { env?: Record<string, string | undefined> }).env ?? {};
}

export function isValidUuid(value: string | undefined | null): boolean {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

/**
 * LOW-P2: 캐시 {active, checkedAt}를 읽고 TTL 만료·손상(NaN/음수/미래 시각) 시 fail-safe 무효화한다.
 */
export function readCachedLicense(
  storage: StorageLike | null = getDefaultStorage(),
  opts: { now?: number; ttlMs?: number } = {},
): LicenseCacheRecord | null {
  if (!storage) return null;
  const now = opts.now ?? Date.now();
  const ttlMs = opts.ttlMs ?? DEFAULT_LICENSE_CACHE_TTL_MS;
  try {
    const raw = storage.getItem(LICENSE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LicenseCacheRecord>;
    if (
      typeof parsed.active !== 'boolean' ||
      typeof parsed.checkedAt !== 'number' ||
      !Number.isFinite(parsed.checkedAt) ||
      parsed.checkedAt <= 0
    ) {
      storage.removeItem(LICENSE_CACHE_KEY);
      return null;
    }
    // 미래 시각 변조·손상 또는 TTL 초과 시 무기한 active 잔존 차단
    if (parsed.checkedAt > now + MAX_CLOCK_SKEW_MS || now - parsed.checkedAt > ttlMs) {
      storage.removeItem(LICENSE_CACHE_KEY);
      return null;
    }
    return { active: parsed.active, checkedAt: parsed.checkedAt };
  } catch {
    try {
      storage.removeItem(LICENSE_CACHE_KEY);
    } catch {
      // ignore storage cleanup errors
    }
    return null;
  }
}

export function writeCachedLicense(
  active: boolean,
  storage: StorageLike | null = getDefaultStorage(),
  now = Date.now(),
): void {
  if (!storage) return;
  try {
    if (!active) {
      storage.removeItem(LICENSE_CACHE_KEY);
      return;
    }
    const record: LicenseCacheRecord = { active: true, checkedAt: now };
    storage.setItem(LICENSE_CACHE_KEY, JSON.stringify(record));
  } catch {
    // 저장소 제한 환경에서는 메모리 결과만 반환
  }
}

function isGrantedResponse(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object') return false;
  const record = payload as Record<string, unknown>;
  return typeof record.status === 'string' && record.status.toLowerCase() === 'granted';
}

export async function validatePolarLicenseKey(
  rawKey: string,
  opts: {
    organizationId?: string;
    benefitId?: string;
    endpoint?: string;
    /** M-1 (202·203): 브라우저 CORS preflight 차단 방지를 위해 기본 미전송. Gate B OPTIONS 실측 허용 확인 후에만 명시 전달 */
    apiVersion?: string;
    fetchImpl?: FetchLike;
    storage?: StorageLike | null;
    now?: number;
    ttlMs?: number;
  } = {},
): Promise<LicenseValidationResult> {
  const key = rawKey.trim();
  const now = opts.now ?? Date.now();
  const storage = opts.storage === undefined ? getDefaultStorage() : opts.storage;
  const cached = readCachedLicense(storage, { now, ttlMs: opts.ttlMs });
  const cachedActive = cached?.active === true;

  // 빈 키는 네트워크 호출 0회로 즉시 거부 (기존 유효 캐시 미변경)
  if (!key) {
    return {
      ok: false,
      active: cachedActive,
      reason: 'empty',
      keptCache: cachedActive,
    };
  }

  // LOW-P3 (196 §1): organization_id(UUID)는 Polar /validate 필수 필드 — 누락/오형식 시 0회 호출
  const env = getViteEnv();
  const orgId = (opts.organizationId ?? env.VITE_POLAR_ORG_ID ?? '').trim();
  if (!isValidUuid(orgId)) {
    return {
      ok: false,
      active: cachedActive,
      reason: 'missing_org_id',
      keptCache: cachedActive,
    };
  }

  const benefitId = (opts.benefitId ?? env.VITE_POLAR_BENEFIT_ID ?? '').trim();
  const fetchImpl: FetchLike | undefined =
    opts.fetchImpl ?? (typeof fetch === 'function' ? (fetch as unknown as FetchLike) : undefined);
  if (!fetchImpl) {
    return {
      ok: false,
      active: cachedActive,
      reason: 'network_error',
      keptCache: cachedActive,
    };
  }

  const endpoint = (opts.endpoint ?? env.VITE_POLAR_VALIDATE_ENDPOINT ?? '').trim() || POLAR_VALIDATE_ENDPOINT;
  const apiVersion = opts.apiVersion?.trim() ?? '';
  const dedupeKey = `${endpoint}|${orgId}|${benefitId}|${apiVersion}|${key}`;
  const existing = inFlightValidations.get(dedupeKey);
  if (existing) {
    return existing;
  }

  const body: Record<string, string> = {
    key,
    organization_id: orgId,
  };
  if (isValidUuid(benefitId)) {
    body.benefit_id = benefitId;
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiVersion) {
    headers['Polar-Version'] = apiVersion;
  }

  const requestPromise = (async (): Promise<LicenseValidationResult> => {
    try {
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });

      // LOW-P1 (194 · 196 §1~§2): 429/408/5xx는 일시 오류 → 기존 유효 캐시 보존
      if (res.status >= 500 || res.status === 429 || res.status === 408) {
        return {
          ok: false,
          active: cachedActive,
          reason: 'network_error',
          keptCache: cachedActive,
        };
      }

      // 196 §1~§2: 422 스키마 불일치는 invalid로 덮어쓰지 않고 기존 유효 캐시 보존
      if (res.status === 422) {
        return {
          ok: false,
          active: cachedActive,
          reason: 'schema_error',
          keptCache: cachedActive,
        };
      }

      // 403(Polar API 2027-01 revoked 재활성화·권한 거부 · 274·275-제미나이), 404(미존재·revoked·disabled·expired·불일치), 400(쿼터 초과 등)은 접근 차단 확정
      if (res.status === 403 || res.status === 404 || res.status === 400 || !res.ok) {
        writeCachedLicense(false, storage, now);
        return {
          ok: false,
          active: false,
          reason: 'invalid',
          keptCache: false,
        };
      }

      const data = await res.json();
      if (isGrantedResponse(data)) {
        writeCachedLicense(true, storage, now);
        return {
          ok: true,
          active: true,
          reason: 'valid',
          keptCache: false,
        };
      }

      writeCachedLicense(false, storage, now);
      return {
        ok: false,
        active: false,
        reason: 'invalid',
        keptCache: false,
      };
    } catch {
      return {
        ok: false,
        active: cachedActive,
        reason: 'network_error',
        keptCache: cachedActive,
      };
    } finally {
      inFlightValidations.delete(dedupeKey);
    }
  })();

  inFlightValidations.set(dedupeKey, requestPromise);
  return requestPromise;
}
