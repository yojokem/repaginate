// 병합 코어 (805 §7, 808 b8423ab 재베이스, 0089 실용 Pro $29 #2): 여러 원고를 1권으로 병합하는 순수 함수.
// UI·파일 선택·내려받기 배선 없음. 네트워크·새 의존성 0. 게이트(isPro) 판단은 호출부(app.ts) 몫.
import { MAX_INPUT_BYTES } from '../core/transpile';
import {
  utf8Bytes,
  serializeRpage,
  FILE_TOO_LARGE_MESSAGE,
  SAVE_TOO_LARGE_MESSAGE,
  type PresetId,
  type LayoutPrefs,
  type HeaderFooterPrefs,
} from './rpage-io';

export interface MergeInput {
  name: string;
  text: string;
}

export const MAX_MERGE_FILES = 20;
export const MERGE_SEPARATOR = '\n\n<!-- pagebreak -->\n\n';

export type MergeResult =
  | { ok: true; markdown: string; bytes: number; chapters: string[]; toc: string[] }
  | { ok: false; reason: 'empty' | 'too-many' | 'too-large'; bytes: number };

const H1_RE = /^#\s+\S/m;
const FENCE_RE = /^\s*(```|~~~)/;

/** 파일명순(숫자 인식) 비교. 병합 패널이 파일을 추가할 때도 같은 규칙으로 처음 순서를 잡는다. */
export function compareMergeNames(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
}

/** 파일명에서 확장자를 떼고 장 제목으로 쓴다. 비어 있으면 "Chapter N". */
export function chapterTitle(name: string, index: number): string {
  const base = name.replace(/^.*[\\/]/, '').replace(/\.(md|markdown|txt)$/i, '').trim();
  const clean = base.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 60).trim();
  return clean || `Chapter ${index + 1}`;
}

function normalizeText(text: string): string {
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\s+$/, '');
}

/** 코드 펜스 밖 첫 H1의 글자(없으면 null). */
function firstTopHeading(text: string): string | null {
  let inFence = false;
  for (const line of text.split('\n')) {
    if (FENCE_RE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (!inFence && H1_RE.test(line)) return line.replace(/^#\s+/, '').replace(/\s+#+\s*$/, '').trim();
  }
  return null;
}

// 0156 (1043 P1 병합 패널 TOC): 1권 맨 앞 목차 쪽 제목. 목차 쪽은 장으로 세지 않는다.
export const MERGE_TOC_TITLE = '목차';

/** 0156: 장 제목 목록으로 목차 쪽 마크다운을 만든다(번호 목록). 제목 안 줄바꿈·제어문자는 지운다. */
export function buildMergeToc(titles: readonly string[]): string {
  const lines = titles.map((t, i) => `${i + 1}. ${t.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()}`);
  return `# ${MERGE_TOC_TITLE}\n\n${lines.join('\n')}`;
}

/**
 * 파일명순(숫자 인식)으로 정렬해 장 경계마다 수동 쪽 나눔 마커를 넣고 합친다.
 * H1이 없는 원고에는 파일명 기반 H1을 붙여 목차(outline)에 장이 잡히게 한다.
 * 합계가 MAX_INPUT_BYTES(65,536 B)를 넘으면 잘라내지 않고 거부한다.
 */
export function mergeDocuments(
  inputs: readonly MergeInput[],
  opts: { order?: 'name' | 'given'; toc?: boolean } = {},
): MergeResult {
  const docs = inputs
    .map((d) => ({ name: d.name, text: normalizeText(d.text) }))
    .filter((d) => d.text.length > 0);
  if (docs.length === 0) return { ok: false, reason: 'empty', bytes: 0 };
  if (docs.length > MAX_MERGE_FILES) return { ok: false, reason: 'too-many', bytes: 0 };

  // 0138: 병합 패널에서 사용자가 정한 순서를 지키려면 order: 'given'. 기본은 기존대로 파일명순.
  if (opts.order !== 'given') docs.sort(compareMergeNames);

  const chapters: string[] = [];
  const toc: string[] = [];
  const parts = docs.map((d, i) => {
    const title = chapterTitle(d.name, i);
    chapters.push(title);
    const h1 = firstTopHeading(d.text);
    toc.push(h1 || title);
    return h1 !== null ? d.text : `# ${title}\n\n${d.text}`;
  });
  // 0156: toc가 켜지면 맨 앞에 목차 쪽 1장을 두고 쪽 나눔으로 장과 가른다. 바이트 상한은 목차 포함으로 잰다.
  if (opts.toc) parts.unshift(buildMergeToc(toc));
  const markdown = parts.join(MERGE_SEPARATOR) + '\n';
  const bytes = utf8Bytes(markdown);
  if (bytes > MAX_INPUT_BYTES) return { ok: false, reason: 'too-large', bytes };
  return { ok: true, markdown, bytes, chapters, toc };
}

// 0089 (875·879·885 §5-2): 1권 Export. 병합 결과를 .rpage 한 권으로 직렬화하는 순수 함수.
// 내려받기·UI·게이트 배선 없음(호출부 몫). 2 MB 상한은 serializeRpage가 그대로 지킨다.
export type MergeFailReason = 'empty' | 'too-many' | 'too-large' | 'save-too-large';

export const MERGE_FAIL_MESSAGES: Record<MergeFailReason, string> = {
  empty: '합칠 원고가 없어요. 내용이 있는 파일을 골라 주세요.',
  'too-many': `한 번에 ${MAX_MERGE_FILES}개까지 합칠 수 있어요.`,
  'too-large': `합친 원고가 ${MAX_INPUT_BYTES.toLocaleString('en-US')} B를 넘어요. 파일 수를 줄여 다시 시도해 주세요. 원고는 그대로 있어요.`,
  'save-too-large': SAVE_TOO_LARGE_MESSAGE,
};

export type MergedBookResult =
  | { ok: true; json: string; fileName: string; chapters: string[]; bytes: number }
  | { ok: false; reason: MergeFailReason; message: string; bytes: number };

/** 내려받을 1권 파일명. 날짜는 UTC 기준 YYYYMMDD(exportRpage와 같은 규칙). */
export function mergedBookFileName(now: Date = new Date()): string {
  return `repaginate-book-${now.toISOString().slice(0, 10).replace(/-/g, '')}.rpage`;
}

export function exportMergedBook(
  inputs: readonly MergeInput[],
  opts: { preset: PresetId; layout?: LayoutPrefs; hf?: HeaderFooterPrefs; now?: Date; order?: 'name' | 'given'; toc?: boolean },
): MergedBookResult {
  const merged = mergeDocuments(inputs, { order: opts.order, toc: opts.toc });
  if (!merged.ok) {
    return { ok: false, reason: merged.reason, message: MERGE_FAIL_MESSAGES[merged.reason], bytes: merged.bytes };
  }
  let json: string;
  try {
    json = serializeRpage(opts.preset, merged.markdown, opts.layout, undefined, opts.hf);
  } catch (err) {
    if (err instanceof Error && err.message === FILE_TOO_LARGE_MESSAGE) {
      return { ok: false, reason: 'save-too-large', message: MERGE_FAIL_MESSAGES['save-too-large'], bytes: merged.bytes };
    }
    throw err;
  }
  return { ok: true, json, fileName: mergedBookFileName(opts.now), chapters: merged.chapters, bytes: merged.bytes };
}
