import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { LOCAL_DB_NAMES, wipeAllLocalData } from '../../src/lib/draft-store';
import { BRAND_KIT_DB_NAME } from '../../src/lib/brand-kit';

// 0182 (1235-클로드B MED-1235-1): [이 기기 기록 모두 지우기]가 브랜드 키트 DB(repaginate_kits)도 지운다.
type Req = { onsuccess?: () => void; onerror?: () => void; onblocked?: () => void; error?: unknown };

function stubIdb() {
  const names: string[] = [];
  const reqs: Req[] = [];
  vi.stubGlobal('indexedDB', {
    deleteDatabase: (name: string) => {
      names.push(name);
      const r: Req = {};
      reqs.push(r);
      return r;
    },
  });
  vi.stubGlobal('localStorage', { clear: () => {} });
  return { names, reqs };
}

describe('0182 모두 지우기 = 초안·버전 기록 + 브랜드 키트', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('1. 지울 DB 목록에 repaginate_local과 repaginate_kits가 모두 있다', () => {
    expect(BRAND_KIT_DB_NAME).toBe('repaginate_kits');
    expect([...LOCAL_DB_NAMES]).toEqual(['repaginate_local', 'repaginate_kits']);
  });

  it('2. 두 DB 모두 deleteDatabase를 부르고, 둘 다 성공해야 완료', async () => {
    const { names, reqs } = stubIdb();
    let done = false;
    const p = wipeAllLocalData().then(() => { done = true; });
    expect(names).toEqual(['repaginate_local', 'repaginate_kits']);
    reqs[0].onsuccess?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(done).toBe(false); // 브랜드 키트 DB가 아직 안 지워졌으면 완료가 아니다
    reqs[1].onsuccess?.();
    await p;
    expect(done).toBe(true);
  });

  it('3. 브랜드 키트 DB가 다른 탭 때문에 막히면 전체를 DELETE_BLOCKED로 거절', async () => {
    const { reqs } = stubIdb();
    const p = wipeAllLocalData();
    const pAssert = expect(p).rejects.toThrow('DELETE_BLOCKED');
    reqs[0].onsuccess?.();
    reqs[1].onblocked?.();
    await pAssert;
  });

  it('4. 앱 배선: 지우기 성공 뒤 브랜드 키트 패널을 다시 읽는다', () => {
    const app = readFileSync('src/ui/app.ts', 'utf8');
    expect(app).toMatch(/historyPanel\.refresh\(\);\n\s+brandKitPanel\.sync\(\); \/\/ 0182/);
  });
});
