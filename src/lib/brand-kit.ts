// 0084 (859 설계 · 860 §6-1 승인): 브랜드 키트 = 이름 + 머리글·바닥글·쪽번호(hf) 묶음, 로컬 저장·재사용만.
// - 842 §3 화이트리스트 2번. Free의 문서별 hf 편집은 그대로 100% 열림, Pro가 얻는 것은 "묶음 저장 후 재사용"뿐.
// - 게이트 신설 0: 호출부가 resolveFeatureGate(pro-modal.ts)의 gate.isPro만 넘긴다. ENABLE_PRO_UI=false 동안 UI 비노출.
// - 저장소: 별도 IndexedDB repaginate_kits v1(초안 DB repaginate_local 무변경). 실패 시 메모리 폴백.
// - .rpage 스키마 변경 0: 키트는 파일에 들어가지 않는다. LayoutPrefs(1번 프리셋)와 분리.
import { parseHf, sanitizeHfText, type HeaderFooterPrefs } from './rpage-io';

export interface BrandKit {
  id: string;
  name: string;
  hf: HeaderFooterPrefs;
  updatedAt: number;
}

export const MAX_KITS = 5;
export const MAX_KITS_BYTES = 16 * 1024;
/** rpage-io DOC_ID_RE와 같은 형식(그쪽은 비공개라 같은 규칙을 여기 둔다). */
const KIT_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export type KitSaveResult =
  | { ok: true; kit: BrandKit }
  | { ok: false; reason: 'NOT_PRO' | 'INVALID' | 'LIMIT_COUNT' | 'LIMIT_BYTES' | 'STORAGE_QUOTA_EXCEEDED' };

/** 잘못된 항목은 버린다(에러 아님). 같은 id 중복은 앞의 것만. 상한 5개까지만 남긴다. */
export function parseKits(v: unknown): BrandKit[] {
  if (!Array.isArray(v)) return [];
  const out: BrandKit[] = [];
  const seen = new Set<string>();
  for (const item of v) {
    if (out.length >= MAX_KITS) break;
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
    const o = item as Record<string, unknown>;
    if (typeof o.id !== 'string' || !KIT_ID_RE.test(o.id) || seen.has(o.id)) continue;
    const name = sanitizeHfText(o.name);
    const hf = parseHf(o.hf);
    if (!name || !hf) continue;
    const updatedAt = typeof o.updatedAt === 'number' && Number.isSafeInteger(o.updatedAt) && o.updatedAt >= 0 ? o.updatedAt : 0;
    seen.add(o.id);
    out.push({ id: o.id, name, hf, updatedAt });
  }
  return out;
}

export function kitsByteSize(kits: readonly BrandKit[]): number {
  return new TextEncoder().encode(JSON.stringify(kits)).byteLength;
}

/** 순수 함수: hf만 키트 값으로 덮고 markdown·preset·layout 등 나머지는 그대로 둔다. */
export function applyKit<T extends { hf?: HeaderFooterPrefs }>(kit: BrandKit, current: T): T {
  return { ...current, hf: { ...kit.hf } };
}

/** 저장 계획(순수): 기존 목록에 새 키트를 더한 결과 또는 거부 사유. 기존 키트는 바뀌지 않는다. */
export function planSaveKit(
  kits: readonly BrandKit[],
  name: unknown,
  hf: unknown,
  isPro: boolean,
  id: string,
  now: number,
): { ok: true; kits: BrandKit[]; kit: BrandKit } | { ok: false; reason: 'NOT_PRO' | 'INVALID' | 'LIMIT_COUNT' | 'LIMIT_BYTES' } {
  if (!isPro) return { ok: false, reason: 'NOT_PRO' };
  const cleanName = sanitizeHfText(name);
  const cleanHf = parseHf(hf);
  if (!cleanName || !cleanHf || !KIT_ID_RE.test(id)) return { ok: false, reason: 'INVALID' };
  if (kits.length >= MAX_KITS) return { ok: false, reason: 'LIMIT_COUNT' };
  const kit: BrandKit = { id, name: cleanName, hf: cleanHf, updatedAt: now };
  const next = [...kits, kit];
  if (kitsByteSize(next) > MAX_KITS_BYTES) return { ok: false, reason: 'LIMIT_BYTES' };
  return { ok: true, kits: next, kit };
}

/** 0088: 이름 변경 계획(순수). 이름만 바꾸고 hf·id·순서는 그대로. 같은 이름이면 변경 없음 처리는 호출부 몫. */
export function planRenameKit(
  kits: readonly BrandKit[],
  id: string,
  name: unknown,
  isPro: boolean,
  now: number,
): { ok: true; kits: BrandKit[]; kit: BrandKit } | { ok: false; reason: 'NOT_PRO' | 'INVALID' | 'LIMIT_BYTES' } {
  if (!isPro) return { ok: false, reason: 'NOT_PRO' };
  const cleanName = sanitizeHfText(name);
  const idx = kits.findIndex((k) => k.id === id);
  if (!cleanName || idx < 0) return { ok: false, reason: 'INVALID' };
  const kit: BrandKit = { ...kits[idx], hf: { ...kits[idx].hf }, name: cleanName, updatedAt: now };
  const next = kits.map((k, i) => (i === idx ? kit : k));
  if (kitsByteSize(next) > MAX_KITS_BYTES) return { ok: false, reason: 'LIMIT_BYTES' };
  return { ok: true, kits: next, kit };
}

/** 0088: 복제 이름. 40자(입력 maxLength) 안에서 " 사본"을 붙인다. */
export function copyKitName(name: string): string {
  const suffix = ' 사본';
  return name.slice(0, Math.max(0, 40 - suffix.length)) + suffix;
}

/** 저장소 백엔드: 목록 전체를 한 키로 읽고 쓴다. 테스트·폴백용으로 바꿔 끼울 수 있다. */
export interface KitBackend {
  read(): Promise<unknown>;
  write(kits: BrandKit[]): Promise<void>;
}

export function memoryKitBackend(): KitBackend {
  let data: unknown = [];
  return {
    read: async () => data,
    write: async (kits) => {
      data = JSON.parse(JSON.stringify(kits));
    },
  };
}

/** 0182 (MED-1235-1): [이 기기 기록 모두 지우기]가 같은 이름으로 지운다(draft-store.ts). */
export const BRAND_KIT_DB_NAME = 'repaginate_kits';
const DB_NAME = BRAND_KIT_DB_NAME;
const STORE_NAME = 'kits';
const KITS_KEY = 'all';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE_NAME);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function idbKitBackend(): KitBackend {
  return {
    async read() {
      const db = await openDb();
      try {
        return await new Promise<unknown>((resolve, reject) => {
          const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(KITS_KEY);
          req.onsuccess = () => resolve(req.result ?? []);
          req.onerror = () => reject(req.error);
        });
      } finally {
        db.close();
      }
    },
    async write(kits) {
      const db = await openDb();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error ?? new Error('TX_ABORTED'));
          tx.objectStore(STORE_NAME).put(kits, KITS_KEY);
        });
      } finally {
        db.close();
      }
    },
  };
}

function newKitId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID().replace(/-/g, '');
  return `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/** 키트 저장소. IndexedDB가 실패하면(시크릿 모드 등) 메모리 폴백으로 앱 중단 없이 계속한다. */
export function createKitStore(primary: KitBackend = idbKitBackend()) {
  const fallback = memoryKitBackend();
  let backend = primary;
  // 0085 (864 LOW-864-1): 저장·삭제는 읽기-수정-쓰기라 동시에 부르면 하나가 유실된다. 한 줄로 세워 차례로 실행한다.
  // 앞 작업이 실패해도 다음 작업은 그대로 진행된다.
  let queue: Promise<unknown> = Promise.resolve();
  function serial<R>(task: () => Promise<R>): Promise<R> {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  }
  async function readAll(): Promise<BrandKit[]> {
    try {
      return parseKits(await backend.read());
    } catch {
      backend = fallback;
      return parseKits(await backend.read());
    }
  }
  return {
    listKits: readAll,
    saveKit(name: unknown, hf: unknown, isPro: boolean): Promise<KitSaveResult> {
      if (!isPro) return Promise.resolve({ ok: false, reason: 'NOT_PRO' });
      return serial(() => saveNow(name, hf, isPro));
    },
    /** 0088: 이름 변경. 저장·삭제와 같은 줄(serial)로 실행한다. */
    renameKit(id: string, name: unknown, isPro: boolean): Promise<KitSaveResult> {
      if (!isPro) return Promise.resolve({ ok: false, reason: 'NOT_PRO' });
      return serial(() => renameNow(id, name, isPro));
    },
    /** 0088: 복제. 새 id로 hf를 그대로 복사하고 상한(5개·16 KiB)은 저장과 같다. */
    duplicateKit(id: string, isPro: boolean): Promise<KitSaveResult> {
      if (!isPro) return Promise.resolve({ ok: false, reason: 'NOT_PRO' });
      return serial(() => duplicateNow(id, isPro));
    },
    /** 사용자 조작 삭제만(확인 1회는 UI 몫). 없는 id면 false. */
    deleteKit(id: string): Promise<boolean> {
      return serial(() => deleteNow(id));
    },
  };
  async function saveNow(name: unknown, hf: unknown, isPro: boolean): Promise<KitSaveResult> {
    const kits = await readAll();
    const plan = planSaveKit(kits, name, hf, isPro, newKitId(), Date.now());
    if (!plan.ok) return plan;
    try {
      await backend.write(plan.kits);
    } catch {
      return { ok: false, reason: 'STORAGE_QUOTA_EXCEEDED' };
    }
    return { ok: true, kit: plan.kit };
  }
  async function renameNow(id: string, name: unknown, isPro: boolean): Promise<KitSaveResult> {
    const plan = planRenameKit(await readAll(), id, name, isPro, Date.now());
    if (!plan.ok) return plan;
    try {
      await backend.write(plan.kits);
    } catch {
      return { ok: false, reason: 'STORAGE_QUOTA_EXCEEDED' };
    }
    return { ok: true, kit: plan.kit };
  }
  async function duplicateNow(id: string, isPro: boolean): Promise<KitSaveResult> {
    const kits = await readAll();
    const src = kits.find((k) => k.id === id);
    if (!src) return { ok: false, reason: 'INVALID' };
    const plan = planSaveKit(kits, copyKitName(src.name), src.hf, isPro, newKitId(), Date.now());
    if (!plan.ok) return plan;
    try {
      await backend.write(plan.kits);
    } catch {
      return { ok: false, reason: 'STORAGE_QUOTA_EXCEEDED' };
    }
    return { ok: true, kit: plan.kit };
  }
  async function deleteNow(id: string): Promise<boolean> {
    const kits = await readAll();
    const next = kits.filter((k) => k.id !== id);
    if (next.length === kits.length) return false;
    try {
      await backend.write(next);
      return true;
    } catch {
      return false;
    }
  }
}
