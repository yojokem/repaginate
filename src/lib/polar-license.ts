/**
 * 151-클로드B P-B1 · 180-Muse M-4 P-A5 · 163 §4:
 * Polar License Keys /validate 단일 호출 검증 모듈.
 * - 접두사(RPAG_ vs RPAG-) 클라이언트 사전 비교 금지 (Gate B 실측 전 단정 금지).
 * - 네트워크 오류/5xx 시 기존 유효 캐시를 유지해 오프라인 잠김 방지.
 * - Zero-PII: 라이선스 키 원문을 /e·콘솔·오류 메시지에 남기지 않음.
 */

export const POLAR_VALIDATE_ENDPOINT = 'https://api.polar.sh/v1/customer-portal/license-keys/validate';
export const LICENSE_CACHE_KEY = 'repaginate:pro_license_v1';

export type LicenseValidateReason = 'valid' | 'empty' | 'invalid' | 'network_error';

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

export type FetchLike = (input: string, init?: RequestInit) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

function getDefaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function readCachedLicense(storage: StorageLike | null = getDefaultStorage()): LicenseCacheRecord | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(LICENSE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LicenseCacheRecord>;
    if (typeof parsed.active !== 'boolean' || typeof parsed.checkedAt !== 'number') return null;
    return { active: parsed.active, checkedAt: parsed.checkedAt };
  } catch {
    return null;
  }
}

export function writeCachedLicense(active: boolean, storage: StorageLike | null = getDefaultStorage(), now = Date.now()): void {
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
  if (typeof record.status === 'string') {
    return record.status.toLowerCase() === 'granted';
  }
  return record.valid === true;
}

export async function validatePolarLicenseKey(
  rawKey: string,
  opts: {
    organizationId?: string;
    endpoint?: string;
    fetchImpl?: FetchLike;
    storage?: StorageLike | null;
    now?: number;
  } = {},
): Promise<LicenseValidationResult> {
  const key = rawKey.trim();
  const storage = opts.storage === undefined ? getDefaultStorage() : opts.storage;
  const cached = readCachedLicense(storage);

  // 빈 키는 네트워크 호출 0회로 즉시 거부 (기존 캐시 미변경)
  if (!key) {
    return {
      ok: false,
      active: cached?.active === true,
      reason: 'empty',
      keptCache: cached?.active === true,
    };
  }

  const fetchImpl: FetchLike | undefined =
    opts.fetchImpl ?? (typeof fetch === 'function' ? (fetch as unknown as FetchLike) : undefined);
  if (!fetchImpl) {
    return {
      ok: false,
      active: cached?.active === true,
      reason: 'network_error',
      keptCache: cached?.active === true,
    };
  }

  const endpoint = opts.endpoint ?? POLAR_VALIDATE_ENDPOINT;
  const body: Record<string, string> = { key };
  if (opts.organizationId?.trim()) {
    body.organization_id = opts.organizationId.trim();
  }

  try {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (res.status >= 500) {
      return {
        ok: false,
        active: cached?.active === true,
        reason: 'network_error',
        keptCache: cached?.active === true,
      };
    }

    if (!res.ok) {
      writeCachedLicense(false, storage, opts.now);
      return {
        ok: false,
        active: false,
        reason: 'invalid',
        keptCache: false,
      };
    }

    const data = await res.json();
    if (isGrantedResponse(data)) {
      writeCachedLicense(true, storage, opts.now);
      return {
        ok: true,
        active: true,
        reason: 'valid',
        keptCache: false,
      };
    }

    writeCachedLicense(false, storage, opts.now);
    return {
      ok: false,
      active: false,
      reason: 'invalid',
      keptCache: false,
    };
  } catch {
    return {
      ok: false,
      active: cached?.active === true,
      reason: 'network_error',
      keptCache: cached?.active === true,
    };
  }
}
