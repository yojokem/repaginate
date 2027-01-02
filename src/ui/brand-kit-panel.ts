// 0087 (868 §5-1 · 869 §4): 브랜드 키트 UI 배선. 842 §3 화이트리스트 2번(묶음 저장·재사용)만.
// - 게이트 신설 0: app.ts의 gate.isPro를 getIsPro로 받는다. ENABLE_PRO_UI=false 동안 패널은 hidden(비노출).
// - Free의 문서별 hf 편집·조판은 무변경. 키트 적용은 hf만 덮고 본문·preset·layout은 그대로(applyKit).
// - 삭제는 사용자 조작 + 확인 1회(confirm 주입). .rpage 스키마 0 · 의존성 0 · 네트워크 0.
import { applyKit, type BrandKit, type KitSaveResult } from '../lib/brand-kit';
import type { HeaderFooterPrefs } from '../lib/rpage-io';
import { createDisclosure } from './disclosure';

export interface KitStoreLike {
  listKits(): Promise<BrandKit[]>;
  saveKit(name: unknown, hf: unknown, isPro: boolean): Promise<KitSaveResult>;
  deleteKit(id: string): Promise<boolean>;
  renameKit(id: string, name: unknown, isPro: boolean): Promise<KitSaveResult>;
  duplicateKit(id: string, isPro: boolean): Promise<KitSaveResult>;
}

export interface BrandKitDeps {
  store: KitStoreLike;
  getIsPro: () => boolean;
  getHf: () => HeaderFooterPrefs | undefined;
  setHf: (hf: HeaderFooterPrefs) => void;
  confirmDelete?: (name: string) => boolean;
}

export const KIT_MESSAGES: Record<
  Exclude<KitSaveResult, { ok: true }>['reason'] | 'NO_HF' | 'SAVED' | 'APPLIED' | 'DELETED' | 'RENAMED' | 'DUPLICATED' | 'ERROR',
  string
> = {
  NOT_PRO: 'Pro에서 브랜드 키트를 저장할 수 있습니다.',
  INVALID: '키트 이름을 입력해 주세요.',
  LIMIT_COUNT: '브랜드 키트는 5개까지 저장됩니다.',
  LIMIT_BYTES: '브랜드 키트 저장 공간(16 KiB)이 가득 찼습니다.',
  STORAGE_QUOTA_EXCEEDED: '브라우저 저장 공간이 부족해 저장하지 못했습니다.',
  NO_HF: '저장할 머리글·바닥글·쪽번호가 없습니다.',
  SAVED: '브랜드 키트를 저장했습니다.',
  APPLIED: '브랜드 키트를 적용했습니다.',
  DELETED: '브랜드 키트를 삭제했습니다.',
  RENAMED: '브랜드 키트 이름을 바꿨습니다.',
  DUPLICATED: '브랜드 키트를 복제했습니다.',
  ERROR: '브랜드 키트 작업 중 문제가 생겼습니다. 다시 시도해 주세요.',
};

/** 0088: 저장소가 예외를 던져도 패널이 멈추지 않게 하나의 오류 문구로 바꾼다. */
async function guard(task: () => Promise<string>): Promise<string> {
  try {
    return await task();
  } catch {
    return KIT_MESSAGES.ERROR;
  }
}

/** DOM 없는 컨트롤러(테스트 대상). 저장 중에는 save를 한 번만 받는다(연타 방지). */
export function createBrandKitController(deps: BrandKitDeps) {
  let saving = false;
  return {
    list: () => deps.store.listKits(),
    get saving() {
      return saving;
    },
    async save(name: string): Promise<string> {
      if (!deps.getIsPro()) return KIT_MESSAGES.NOT_PRO;
      const hf = deps.getHf();
      if (!hf || Object.keys(hf).length === 0) return KIT_MESSAGES.NO_HF;
      if (saving) return '';
      saving = true;
      try {
        return await guard(async () => {
          const res = await deps.store.saveKit(name, hf, deps.getIsPro());
          return res.ok ? KIT_MESSAGES.SAVED : KIT_MESSAGES[res.reason];
        });
      } finally {
        saving = false;
      }
    },
    apply(id: string): Promise<string> {
      return guard(async () => {
        const kit = (await deps.store.listKits()).find((k) => k.id === id);
        if (!kit) return '';
        deps.setHf(applyKit(kit, { hf: deps.getHf() }).hf as HeaderFooterPrefs);
        return KIT_MESSAGES.APPLIED;
      });
    },
    /** 0088: 선택한 키트 이름만 바꾼다(hf 무변경). */
    rename(id: string, name: string): Promise<string> {
      if (!deps.getIsPro()) return Promise.resolve(KIT_MESSAGES.NOT_PRO);
      return guard(async () => {
        const res = await deps.store.renameKit(id, name, deps.getIsPro());
        return res.ok ? KIT_MESSAGES.RENAMED : KIT_MESSAGES[res.reason];
      });
    },
    /** 0088: 선택한 키트를 " 사본" 이름으로 복제한다. */
    duplicate(id: string): Promise<string> {
      if (!deps.getIsPro()) return Promise.resolve(KIT_MESSAGES.NOT_PRO);
      return guard(async () => {
        const res = await deps.store.duplicateKit(id, deps.getIsPro());
        return res.ok ? KIT_MESSAGES.DUPLICATED : KIT_MESSAGES[res.reason];
      });
    },
    remove(id: string): Promise<string> {
      return guard(async () => {
        const kit = (await deps.store.listKits()).find((k) => k.id === id);
        if (!kit) return '';
        const ok = deps.confirmDelete ? deps.confirmDelete(kit.name) : false;
        if (!ok) return '';
        return (await deps.store.deleteKit(id)) ? KIT_MESSAGES.DELETED : '';
      });
    },
  };
}

/** 905: 목록을 다시 그린 뒤 되살릴 선택 id. 이전 값이 남아 있으면 그대로, 아니면 첫 항목(없으면 빈 값). */
export function keepSelectedKitId(prev: string, ids: readonly string[]): string {
  return ids.includes(prev) ? prev : (ids[0] ?? '');
}

/** 툴바용 패널. 처음엔 hidden, app.ts가 gate.isPro일 때만 보인다. */
export function createBrandKitPanel(deps: BrandKitDeps, onStatus: (msg: string) => void) {
  const ctl = createBrandKitController(deps);
  const { el, summary } = createDisclosure(document);
  el.className = 'rp-brand-kit';
  el.hidden = true;
  summary.textContent = '브랜드 키트';
  const select = document.createElement('select');
  select.setAttribute('aria-label', '브랜드 키트 선택');
  const applyBtn = document.createElement('button');
  applyBtn.type = 'button';
  applyBtn.textContent = '적용';
  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.textContent = '삭제';
  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.maxLength = 40;
  nameInput.placeholder = '키트 이름';
  nameInput.setAttribute('aria-label', '키트 이름');
  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.textContent = '현재 머리글·바닥글 저장';
  // 0088: 이름 변경·복제(선택 키트 대상) · 패널 안 상태 줄(877 발견 3: 푸터 문구가 조판 문구로 바로 덮여도 여기 남는다)
  const renameBtn = document.createElement('button');
  renameBtn.type = 'button';
  renameBtn.textContent = '이름 변경';
  renameBtn.title = '입력한 이름으로 선택한 키트 이름을 바꿉니다';
  const dupBtn = document.createElement('button');
  dupBtn.type = 'button';
  dupBtn.textContent = '복제';
  const live = document.createElement('span');
  live.className = 'rp-brand-kit-status';
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');
  const body = document.createElement('div');
  body.className = 'rp-brand-kit-body';
  body.append(select, applyBtn, renameBtn, dupBtn, delBtn, nameInput, saveBtn, live);
  el.append(summary, body);

  async function refresh(): Promise<void> {
    const kits = await ctl.list();
    const prev = select.value;
    select.replaceChildren(
      ...kits.map((k) => {
        const o = document.createElement('option');
        o.value = k.id;
        o.textContent = k.name;
        return o;
      }),
    );
    // 905: 이름 변경·복제·삭제 뒤에도 고른 키트를 그대로 둔다(없어졌으면 첫 항목).
    select.value = keepSelectedKitId(prev, kits.map((k) => k.id));
    applyBtn.disabled = delBtn.disabled = renameBtn.disabled = dupBtn.disabled = kits.length === 0;
  }
  const report = (msg: string) => {
    if (!msg) return;
    live.textContent = msg;
    onStatus(msg);
  };
  applyBtn.addEventListener('click', () => void ctl.apply(select.value).then(report));
  renameBtn.addEventListener('click', () => void ctl.rename(select.value, nameInput.value).then(report).then(refresh));
  dupBtn.addEventListener('click', () => void ctl.duplicate(select.value).then(report).then(refresh));
  delBtn.addEventListener('click', () => void ctl.remove(select.value).then(report).then(refresh));
  saveBtn.addEventListener('click', () => {
    saveBtn.disabled = true;
    void ctl
      .save(nameInput.value)
      .then(report)
      .then(refresh)
      .finally(() => {
        saveBtn.disabled = false;
      });
  });
  return {
    el,
    /** gate 변경 시 호출. Pro가 아니면 숨기고 IDB도 읽지 않는다. */
    sync(): void {
      el.hidden = !deps.getIsPro();
      if (!el.hidden) void refresh().catch(() => report(KIT_MESSAGES.ERROR));
    },
  };
}
