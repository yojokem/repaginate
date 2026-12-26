import { describe, it, expect } from 'vitest';
import {
  LICENSE_CACHE_KEY,
  readCachedLicense,
  validatePolarLicenseKey,
  writeCachedLicense,
  type StorageLike,
} from '../../src/lib/polar-license';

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

describe('Plan A P-A5 — Polar /validate single-call license verifier (151 P-B1 · 180 P-A5)', () => {
  it('1. 정상 키(접두사 무관, RPAG_/RPAG-/임의 형식 모두 /validate 위임) → 활성화 및 캐시 저장', async () => {
    const storage = createMemoryStorage();
    let called = 0;
    const res = await validatePolarLicenseKey('ANYFORMAT-1234-5678', {
      storage,
      now: 1_700_000_000_000,
      fetchImpl: async () => {
        called += 1;
        return {
          ok: true,
          status: 200,
          json: async () => ({ status: 'granted' }),
        };
      },
    });
    expect(called).toBe(1);
    expect(res).toEqual({ ok: true, active: true, reason: 'valid', keptCache: false });
    expect(readCachedLicense(storage)).toEqual({ active: true, checkedAt: 1_700_000_000_000 });
    expect(storage.getItem(LICENSE_CACHE_KEY)).not.toContain('ANYFORMAT');
  });

  it('2. 오타/무효 키(404 또는 revoked) → 비활성화 및 기존 캐시 삭제', async () => {
    const storage = createMemoryStorage();
    writeCachedLicense(true, storage, 1_700_000_000_000);
    const res = await validatePolarLicenseKey('BAD-KEY', {
      storage,
      fetchImpl: async () => ({
        ok: false,
        status: 404,
        json: async () => ({ detail: 'Not found' }),
      }),
    });
    expect(res).toEqual({ ok: false, active: false, reason: 'invalid', keptCache: false });
    expect(readCachedLicense(storage)).toBeNull();
  });

  it('3. 빈 키/공백 → 네트워크 호출 0회로 거부하고 기존 캐시는 건드리지 않는다', async () => {
    const storage = createMemoryStorage();
    writeCachedLicense(true, storage, 1_700_000_000_000);
    let called = 0;
    const res = await validatePolarLicenseKey('   ', {
      storage,
      fetchImpl: async () => {
        called += 1;
        return { ok: true, status: 200, json: async () => ({ status: 'granted' }) };
      },
    });
    expect(called).toBe(0);
    expect(res).toEqual({ ok: false, active: true, reason: 'empty', keptCache: true });
  });

  it('4. 네트워크 실패(예외 또는 503) → 기존 유효 캐시를 유지해 오프라인 잠김을 방지한다', async () => {
    const storage = createMemoryStorage();
    writeCachedLicense(true, storage, 1_700_000_000_000);

    const netErr = await validatePolarLicenseKey('RPAG-TEST-1234', {
      storage,
      fetchImpl: async () => {
        throw new Error('offline');
      },
    });
    expect(netErr).toEqual({ ok: false, active: true, reason: 'network_error', keptCache: true });
    expect(readCachedLicense(storage)?.active).toBe(true);

    const srvErr = await validatePolarLicenseKey('RPAG-TEST-1234', {
      storage,
      fetchImpl: async () => ({
        ok: false,
        status: 503,
        json: async () => ({}),
      }),
    });
    expect(srvErr).toEqual({ ok: false, active: true, reason: 'network_error', keptCache: true });
    expect(readCachedLicense(storage)?.active).toBe(true);
  });
});
