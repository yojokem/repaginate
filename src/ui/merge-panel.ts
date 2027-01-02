// 0138 (1031 FEATURE-SPRINT Track1 · 1034 §5-1 ①): 여러 원고 합치기(842 §3 화이트리스트 4번 배치·병합) UI 실배선.
// - 게이트 신설 0: app.ts의 gate.isPro를 getIsPro로 받는다. ENABLE_PRO_UI=false(v0.1) 동안 패널은 hidden.
// - 파일 고르기(.md/.txt 여러 개) -> 순서 정하기(위로·아래로·빼기·0164 이름순 정렬) -> 장 순서·합계 바이트 미리보기 -> 1권 .rpage 내려받기.
// - 편집기 본문·Zone·검토 목록은 건드리지 않는다(내려받기만). .rpage 스키마 0 · 의존성 0 · 네트워크 0 · 글자는 textContent만.
import { MAX_INPUT_BYTES } from '../core/transpile';
import {
  compareMergeNames,
  exportMergedBook,
  mergeDocuments,
  MAX_MERGE_FILES,
  MERGE_FAIL_MESSAGES,
  type MergeInput,
} from '../lib/merge-docs';
import { parseRpage, type HeaderFooterPrefs, type LayoutPrefs, type PresetId } from '../lib/rpage-io';
import { buildRpageV2, RPAGE_MIME } from '../lib/rpage-v2';
import { createDisclosure } from './disclosure';

export interface MergeDeps {
  getIsPro: () => boolean;
  getPreset: () => PresetId;
  getLayout: () => LayoutPrefs | undefined;
  getHf: () => HeaderFooterPrefs | undefined;
  download: (json: string, fileName: string) => void;
  now?: () => Date;
}

export const MERGE_MESSAGES = {
  NOT_PRO: 'Pro에서 여러 원고를 1권으로 합칠 수 있어요.',
  SKIPPED: '.md·.txt 파일만 합칠 수 있어요. 다른 파일은 건너뛰었어요.',
  ADDED: (n: number) => `원고 ${n}개를 목록에 올렸어요.`,
  CLEARED: '합칠 목록을 비웠어요.',
  DONE: (n: number) => `${n}개 장을 1권 .rpage로 내려받았어요.`,
  READ_FAIL: '파일을 읽지 못했어요. 다시 골라 주세요.',
  EMPTY_LIST: '합칠 원고를 골라 주세요.',
  SORTED: '파일 이름순(1, 2, 10 순)으로 다시 줄 세웠어요.',
  ALREADY_SORTED: '이미 파일 이름순이에요.',
  TOO_BIG: (n: number) => `${n}개 파일이 너무 커서(${MAX_INPUT_BYTES.toLocaleString('en-US')} B 초과) 읽지 않고 건너뛰었어요. 나눠서 올려 주세요.`,
} as const;

/** 0145-2 (1066 §6-1 ②㉡): 정상 파일과 너무 큰 파일이 섞이면 두 안내를 함께 보여 준다(추가 장 수가 덮이지 않게). */
export function mergeReportMessage(addMsg: string, tooBig: number): string {
  if (!tooBig) return addMsg;
  // 0152 (0150 잔여 ㉡): 비 Pro면 합치기 자체가 잠겨 있으므로 NOT_PRO만 보여 준다.
  if (addMsg === MERGE_MESSAGES.NOT_PRO) return addMsg;
  const big = MERGE_MESSAGES.TOO_BIG(tooBig);
  return addMsg ? `${addMsg} ${big}` : big;
}

/** 0153 (1092 §5 (A) · LOW-1093-2): 너무 큰 파일만 골라 읽을 원고가 없어도, 비 Pro면 NOT_PRO를 먼저 알린다. */
export function mergeAddMessage(
  inputs: readonly MergeInput[],
  isPro: boolean,
  add: (inputs: readonly MergeInput[]) => string,
): string {
  if (inputs.length) return add(inputs);
  return isPro ? '' : MERGE_MESSAGES.NOT_PRO;
}

/** 0145 (1055 §4-1 ②): 읽기 전 크기 선검사. 1권 합계 상한보다 큰 파일은 text()로 메모리에 올리지 않는다. */
export async function readMergeInputs(
  files: readonly { name: string; size: number; text: () => Promise<string> }[],
  maxBytes = MAX_INPUT_BYTES,
): Promise<{ inputs: MergeInput[]; tooBig: number }> {
  let tooBig = 0;
  const picked = files.filter((f) => {
    if (isMergeableName(f.name) && f.size > maxBytes) {
      tooBig++;
      return false;
    }
    return true;
  });
  const inputs = await Promise.all(
    picked.map(async (f) => ({ name: f.name, text: isMergeableName(f.name) ? await f.text() : '' })),
  );
  return { inputs, tooBig };
}

const ACCEPT_RE = /\.(md|markdown|txt)$/i;

/** 고를 수 있는 파일인지(확장자 기준). */
export function isMergeableName(name: string): boolean {
  return ACCEPT_RE.test(name);
}

/** DOM 없는 컨트롤러(테스트 대상). 목록 순서가 곧 장 순서다. */
export function createMergeController(deps: MergeDeps) {
  let items: MergeInput[] = [];
  let toc = false; // 0156: 맨 앞 목차 쪽(기본 끔)
  const move = (i: number, d: -1 | 1): boolean => {
    const j = i + d;
    if (i < 0 || i >= items.length || j < 0 || j >= items.length) return false;
    const next = items.slice();
    [next[i], next[j]] = [next[j], next[i]];
    items = next;
    return true;
  };
  return {
    items: (): readonly MergeInput[] => items,
    /** 새 파일은 파일명순으로 정렬해 목록 뒤에 붙인다. 같은 이름은 새 내용으로 바꾼다. */
    add(inputs: readonly MergeInput[]): string {
      if (!deps.getIsPro()) return MERGE_MESSAGES.NOT_PRO;
      const ok = inputs.filter((d) => isMergeableName(d.name));
      const fresh = ok.slice().sort(compareMergeNames);
      const kept = items.filter((d) => !fresh.some((f) => f.name === d.name));
      items = [...kept, ...fresh];
      if (ok.length < inputs.length) return MERGE_MESSAGES.SKIPPED;
      return ok.length ? MERGE_MESSAGES.ADDED(ok.length) : MERGE_MESSAGES.EMPTY_LIST;
    },
    toc: (): boolean => toc,
    /** 0156: 1권 맨 앞에 목차 쪽을 넣을지. */
    setToc(on: boolean): void {
      toc = on;
    },
    /** 0164: 손으로 바꾼 순서를 파일 이름순(숫자는 크기대로)으로 한 번에 되돌린다. 같은 순서면 그대로 둔다. */
    sortByName(): string {
      const next = items.slice().sort(compareMergeNames);
      if (next.every((d, k) => d === items[k])) return MERGE_MESSAGES.ALREADY_SORTED;
      items = next;
      return MERGE_MESSAGES.SORTED;
    },
    up: (i: number) => move(i, -1),
    down: (i: number) => move(i, 1),
    remove(i: number): boolean {
      if (i < 0 || i >= items.length) return false;
      items = items.filter((_, k) => k !== i);
      return true;
    },
    clear(): string {
      items = [];
      return MERGE_MESSAGES.CLEARED;
    },
    /** 미리보기: 장 순서와 합계 바이트. 실패면 사유 문구. */
    preview(): { chapters: string[]; toc: string[]; bytes: number; message: string | null } {
      if (items.length === 0) return { chapters: [], toc: [], bytes: 0, message: null };
      const r = mergeDocuments(items, { order: 'given', toc });
      if (r.ok) return { chapters: r.chapters, toc: toc ? r.toc : [], bytes: r.bytes, message: null };
      return { chapters: [], toc: [], bytes: r.bytes, message: MERGE_FAIL_MESSAGES[r.reason] };
    },
    exportBook(): string {
      if (!deps.getIsPro()) return MERGE_MESSAGES.NOT_PRO;
      if (items.length === 0) return MERGE_MESSAGES.EMPTY_LIST;
      const r = exportMergedBook(items, {
        preset: deps.getPreset(),
        layout: deps.getLayout(),
        hf: deps.getHf(),
        now: deps.now?.(),
        order: 'given',
        toc,
      });
      if (!r.ok) return r.message;
      deps.download(r.json, r.fileName);
      return MERGE_MESSAGES.DONE(r.chapters.length);
    },
  };
}

/** 1334 (축1): 병합본(v1 JSON)을 단일 저장과 같은 v2(ZIP) 컨테이너로 바꾼다. */
export async function mergedBookToV2(json: string, now?: Date): Promise<Uint8Array> {
  const { preset, markdown, layout, hf } = parseRpage(json);
  return buildRpageV2({ preset, markdown, layout, hf }, now);
}

/** 기본 내려받기: exportRpageV2와 같은 Blob 경로(Safari 0바이트 방지 60초 뒤 해제). */
export async function downloadMergedBook(json: string, fileName: string): Promise<void> {
  const bytes = await mergedBookToV2(json);
  const url = URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type: RPAGE_MIME }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function btn(text: string, label?: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  if (label) b.setAttribute('aria-label', label);
  return b;
}

export function createMergePanel(deps: MergeDeps, onStatus: (msg: string) => void) {
  const ctl = createMergeController(deps);
  const { el, summary } = createDisclosure(document);
  el.className = 'rp-brand-kit rp-merge'; // CSS 0: 브랜드 키트 패널 스타일 재사용
  el.hidden = true;
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.md,.markdown,.txt';
  fileInput.multiple = true;
  fileInput.hidden = true;
  const addBtn = btn('원고 추가');
  const list = document.createElement('ol');
  list.className = 'rp-history-list rp-merge-list'; // 0149: 번호는 span 1회만(list-style none) · 상단선 없음 · 행 gap 6px (OBS-1056-1·2)
  const preview = document.createElement('p');
  preview.className = 'rp-merge-preview';
  // 0156: 맨 앞 목차 쪽 켜기(체크박스, 기본 끔). CSS 0: label 안에 input을 둔다.
  const tocLabel = document.createElement('label');
  const tocBox = document.createElement('input');
  tocBox.type = 'checkbox';
  tocBox.checked = false;
  tocLabel.append(tocBox, document.createTextNode(' 맨 앞에 목차 쪽 넣기'));
  const sortBtn = btn('이름순 정렬', '파일 이름순으로 다시 정렬'); // 0164
  const clearBtn = btn('모두 빼기');
  const exportBtn = btn('1권 .rpage 내려받기');
  const live = document.createElement('span');
  live.className = 'rp-brand-kit-status';
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');
  const body = document.createElement('div');
  body.className = 'rp-brand-kit-body';
  body.append(addBtn, fileInput, list, tocLabel, preview, sortBtn, clearBtn, exportBtn, live);
  el.append(summary, body);

  const report = (msg: string) => {
    if (!msg) return;
    live.textContent = msg;
    onStatus(msg);
  };

  function refresh(): void {
    const items = ctl.items();
    summary.textContent = items.length ? `여러 원고 병합 · ${items.length}개` : '여러 원고 병합';
    list.replaceChildren(
      ...items.map((d, i) => {
        const li = document.createElement('li');
        const span = document.createElement('span');
        span.textContent = `${i + 1}. ${d.name}`;
        const up = btn('위로', `${d.name} 위로`);
        const down = btn('아래로', `${d.name} 아래로`);
        const rm = btn('빼기', `${d.name} 빼기`);
        up.disabled = i === 0;
        down.disabled = i === items.length - 1;
        up.addEventListener('click', () => ctl.up(i) && refresh());
        down.addEventListener('click', () => ctl.down(i) && refresh());
        rm.addEventListener('click', () => ctl.remove(i) && refresh());
        li.append(span, up, down, rm);
        return li;
      }),
    );
    list.hidden = items.length === 0;
    const p = ctl.preview();
    preview.textContent =
      items.length === 0
        ? `.md·.txt 원고를 ${MAX_MERGE_FILES}개까지 골라 1권으로 합쳐요.`
        : p.message ??
          `${p.toc.length ? '목차 쪽 + ' : ''}장 순서: ${p.chapters.join(' · ')} · 합계 ${p.bytes.toLocaleString('en-US')} / ${MAX_INPUT_BYTES.toLocaleString('en-US')} B`;
    tocLabel.hidden = items.length === 0;
    sortBtn.disabled = items.length < 2;
    clearBtn.disabled = items.length === 0;
    exportBtn.disabled = items.length === 0 || p.message !== null;
  }

  addBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const files = Array.from(fileInput.files ?? []);
    fileInput.value = '';
    if (files.length === 0) return;
    void readMergeInputs(files)
      .then(({ inputs, tooBig }) => {
        const msg = mergeAddMessage(inputs, deps.getIsPro(), ctl.add);
        report(mergeReportMessage(msg, tooBig));
      })
      .catch(() => report(MERGE_MESSAGES.READ_FAIL))
      .finally(refresh);
  });
  tocBox.addEventListener('change', () => {
    ctl.setToc(tocBox.checked);
    refresh();
  });
  sortBtn.addEventListener('click', () => {
    report(ctl.sortByName());
    refresh();
  });
  clearBtn.addEventListener('click', () => {
    report(ctl.clear());
    refresh();
  });
  exportBtn.addEventListener('click', () => report(ctl.exportBook()));
  refresh();

  return {
    el,
    /** gate 변경 시 호출. Pro가 아니면 숨긴다. */
    sync(): void {
      el.hidden = !deps.getIsPro();
    },
  };
}
