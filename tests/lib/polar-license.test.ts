import { describe, it, expect } from 'vitest';
import {
  DEFAULT_LICENSE_CACHE_TTL_MS,
  LICENSE_CACHE_KEY,
  POLAR_API_VERSION,
  readCachedLicense,
  validatePolarLicenseKey,
  writeCachedLicense,
  type StorageLike,
} from '../../src/lib/polar-license';

const TEST_ORG_ID = '11111111-2222-4333-8444-555555555555';
const TEST_BENEFIT_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const BASE_NOW = 1_700_000_000_000;

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('Plan A P-A5 + LOW-P1~P3 — Polar /validate (194-클로드B · 196-Gemini-Agent)', () => {
  it('1. [LOW-P3 · M-1] 기본 호출은 Polar-Version 커스텀 헤더 없이 organization_id·benefit_id만 전송하고, apiVersion 명시 시에만 헤더 포함', async () => {
    const storage = createMemoryStorage();
    let capturedBody: Record<string, unknown> | null = null;
    let capturedHeaders: Record<string, string> = {};
    const res = await validatePolarLicenseKey('ANYFORMAT-1234-5678', {
      organizationId: TEST_ORG_ID,
      benefitId: TEST_BENEFIT_ID,
      storage,
      now: BASE_NOW,
      fetchImpl: async (_url, init) => {
        capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
        capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return {
          ok: true,
          status: 200,
          json: async () => ({ status: 'granted' }),
        };
      },
    });
    expect(capturedHeaders).toEqual({ 'Content-Type': 'application/json' });
    expect('Polar-Version' in capturedHeaders).toBe(false);
    expect(capturedBody).toEqual({
      key: 'ANYFORMAT-1234-5678',
      organization_id: TEST_ORG_ID,
      benefit_id: TEST_BENEFIT_ID,
    });
    expect(res).toEqual({ ok: true, active: true, reason: 'valid', keptCache: false });
    expect(readCachedLicense(storage, { now: BASE_NOW })).toEqual({ active: true, checkedAt: BASE_NOW });
    expect(storage.getItem(LICENSE_CACHE_KEY)).not.toContain('ANYFORMAT');

    // Gate B OPTIONS 실측 허용 확인 후 명시 opt-in 경로
    let optInVersion = '';
    await validatePolarLicenseKey('OPTIN-KEY', {
      organizationId: TEST_ORG_ID,
      apiVersion: POLAR_API_VERSION,
      storage,
      now: BASE_NOW,
      fetchImpl: async (_url, init) => {
        optInVersion = ((init?.headers ?? {}) as Record<string, string>)['Polar-Version'] ?? '';
        return { ok: true, status: 200, json: async () => ({ status: 'granted' }) };
      },
    });
    expect(optInVersion).toBe(POLAR_API_VERSION);
  });

  it('2. [LOW-P3] organization_id 누락 또는 비-UUID 형식 → 네트워크 호출 0회 & 기존 유효 캐시 유지', async () => {
    const storage = createMemoryStorage();
    writeCachedLicense(true, storage, BASE_NOW);
    let called = 0;
    const resMissing = await validatePolarLicenseKey('RPAG-TEST-1234', {
      organizationId: '',
      storage,
      now: BASE_NOW,
      fetchImpl: async () => {
        called += 1;
        return { ok: true, status: 200, json: async () => ({ status: 'granted' }) };
      },
    });
    const resMalformed = await validatePolarLicenseKey('RPAG-TEST-1234', {
      organizationId: 'not-a-uuid',
      storage,
      now: BASE_NOW,
      fetchImpl: async () => {
        called += 1;
        return { ok: true, status: 200, json: async () => ({ status: 'granted' }) };
      },
    });
    expect(called).toBe(0);
    expect(resMissing).toEqual({ ok: false, active: true, reason: 'missing_org_id', keptCache: true });
    expect(resMalformed).toEqual({ ok: false, active: true, reason: 'missing_org_id', keptCache: true });
  });

  it('3. [LOW-P1] 404/400 확정 거부 → invalid 반환 및 캐시 삭제', async () => {
    const storage = createMemoryStorage();
    writeCachedLicense(true, storage, BASE_NOW);
    const res404 = await validatePolarLicenseKey('BAD-KEY', {
      organizationId: TEST_ORG_ID,
      storage,
      now: BASE_NOW,
      fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({ detail: 'Not found' }) }),
    });
    expect(res404).toEqual({ ok: false, active: false, reason: 'invalid', keptCache: false });
    expect(readCachedLicense(storage, { now: BASE_NOW })).toBeNull();

    writeCachedLicense(true, storage, BASE_NOW);
    const res400 = await validatePolarLicenseKey('QUOTA-EXCEEDED', {
      organizationId: TEST_ORG_ID,
      storage,
      now: BASE_NOW,
      fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({ detail: 'BadRequest' }) }),
    });
    expect(res400).toEqual({ ok: false, active: false, reason: 'invalid', keptCache: false });
    expect(readCachedLicense(storage, { now: BASE_NOW })).toBeNull();
  });

  it('4. [LOW-P1] 429 · 408 · 503 · 네트워크 예외 · 422 → 기존 유효 캐시 보존 (invalid 덮어쓰기 금지)', async () => {
    const storage = createMemoryStorage();
    writeCachedLicense(true, storage, BASE_NOW);

    for (const status of [429, 408, 503]) {
      const res = await validatePolarLicenseKey('RPAG-TEST-1234', {
        organizationId: TEST_ORG_ID,
        storage,
        now: BASE_NOW,
        fetchImpl: async () => ({ ok: false, status, json: async () => ({}) }),
      });
      expect(res).toEqual({ ok: false, active: true, reason: 'network_error', keptCache: true });
      expect(readCachedLicense(storage, { now: BASE_NOW })?.active).toBe(true);
    }

    const res422 = await validatePolarLicenseKey('RPAG-TEST-1234', {
      organizationId: TEST_ORG_ID,
      storage,
      now: BASE_NOW,
      fetchImpl: async () => ({ ok: false, status: 422, json: async () => ({ detail: [] }) }),
    });
    expect(res422).toEqual({ ok: false, active: true, reason: 'schema_error', keptCache: true });
    expect(readCachedLicense(storage, { now: BASE_NOW })?.active).toBe(true);

    const resThrow = await validatePolarLicenseKey('RPAG-TEST-1234', {
      organizationId: TEST_ORG_ID,
      storage,
      now: BASE_NOW,
      fetchImpl: async () => {
        throw new Error('offline');
      },
    });
    expect(resThrow).toEqual({ ok: false, active: true, reason: 'network_error', keptCache: true });
  });

  it('5. [LOW-P2] TTL 초과 및 손상(NaN · 음수 · 미래 시각) 캐시 fail-safe 무효화', () => {
    const storage = createMemoryStorage();
    writeCachedLicense(true, storage, BASE_NOW);
    // TTL 이내 정상
    expect(readCachedLicense(storage, { now: BASE_NOW + DEFAULT_LICENSE_CACHE_TTL_MS - 1_000 })?.active).toBe(true);
    // TTL 초과 → null + 삭제
    expect(readCachedLicense(storage, { now: BASE_NOW + DEFAULT_LICENSE_CACHE_TTL_MS + 1_000 })).toBeNull();
    expect(storage.getItem(LICENSE_CACHE_KEY)).toBeNull();

    // 손상·음수·미래 시각 → 전부 fail-safe null + 삭제
    for (const bad of [
      JSON.stringify({ active: true, checkedAt: Number.NaN }),
      JSON.stringify({ active: true, checkedAt: -1 }),
      JSON.stringify({ active: true, checkedAt: BASE_NOW + 60 * 60 * 1000 }),
      '{corrupted-json',
    ]) {
      storage.setItem(LICENSE_CACHE_KEY, bad);
      expect(readCachedLicense(storage, { now: BASE_NOW })).toBeNull();
      expect(storage.getItem(LICENSE_CACHE_KEY)).toBeNull();
    }
  });

  it('6. 빈 키/공백 → 네트워크 호출 0회 & 유효 캐시 유지', async () => {
    const storage = createMemoryStorage();
    writeCachedLicense(true, storage, BASE_NOW);
    let called = 0;
    const res = await validatePolarLicenseKey('   ', {
      organizationId: TEST_ORG_ID,
      storage,
      now: BASE_NOW,
      fetchImpl: async () => {
        called += 1;
        return { ok: true, status: 200, json: async () => ({ status: 'granted' }) };
      },
    });
    expect(called).toBe(0);
    expect(res).toEqual({ ok: false, active: true, reason: 'empty', keptCache: true });
  });

  it('7. [196 §2 Rate Limit 방어] 동시 중복 /validate 호출 시 단일 in-flight 요청으로 디듀프', async () => {
    const storage = createMemoryStorage();
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return { ok: true, status: 200, json: async () => ({ status: 'granted' }) };
    };
    const [a, b] = await Promise.all([
      validatePolarLicenseKey('DEDUPE-KEY', { organizationId: TEST_ORG_ID, storage, now: BASE_NOW, fetchImpl }),
      validatePolarLicenseKey('DEDUPE-KEY', { organizationId: TEST_ORG_ID, storage, now: BASE_NOW, fetchImpl }),
    ]);
    expect(calls).toBe(1);
    expect(a).toEqual({ ok: true, active: true, reason: 'valid', keptCache: false });
    expect(b).toEqual(a);
  });

  it('8. [Polar API 2027-01 · 274·275-제미나이] HTTP 403(revoked/권한 거부)도 404와 동일하게 캐시 삭제·invalid 반환 및 /validate 단독 호출 유지', async () => {
    const storage = createMemoryStorage();
    writeCachedLicense(true, storage, BASE_NOW);
    let calledUrl = '';
    const res403 = await validatePolarLicenseKey('REVOKED-KEY-2027', {
      organizationId: TEST_ORG_ID,
      storage,
      now: BASE_NOW,
      fetchImpl: async (url) => {
        calledUrl = url;
        return { ok: false, status: 403, json: async () => ({ detail: 'License key revoked' }) };
      },
    });
    expect(calledUrl).toBe('https://api.polar.sh/v1/customer-portal/license-keys/validate');
    expect(calledUrl).not.toContain('/activate');
    expect(res403).toEqual({ ok: false, active: false, reason: 'invalid', keptCache: false });
    expect(readCachedLicense(storage, { now: BASE_NOW })).toBeNull();
  });
});
