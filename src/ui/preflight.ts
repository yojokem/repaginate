// 0143 (1043 §4 P1 프리플라이트 · 1053 §8-1 A): 원고 점검 + 원클릭 고치기. 무료 100% · 게이트 없음 · 네트워크 0 · 저장소 0 · .rpage 스키마 0.
// - 조판 전에 원고에서 흔한 문제를 찾는다: 빈 줄 과다(빈 쪽·큰 공백), 줄 끝 공백, 보이지 않는 특수 공백, '#' 뒤 띄어쓰기 없는 제목,
//   PDF·메신저에서 붙여넣어 문장 중간에 끊긴 한글 줄, 본문 없는 제목. 앞의 다섯 가지는 한 번에 고칠 수 있다.
// - 0155 (1043 P1 프리플라이트 확장): 닫히지 않은 코드 블록(뒤 본문 전체가 코드로 찍힘, 원클릭으로 끝에 닫는 줄 추가),
//   제목 단계 건너뜀(# 다음 바로 ###, 목차·번호가 어긋남, 보기만).
// - 0162 (1043 P1 프리플라이트 확장): 주소가 빈 링크·그림 '[글](  )'·'![설명]()'(PDF에서 눌러도 아무 데도 안 가고
//   그림은 빈 칸으로 찍힘). 원클릭으로 괄호를 떼고 글자(그림은 설명)만 남긴다. 인라인 코드 안은 건너뛴다.
// - 모든 정규식은 중첩 수량자 없이 한 줄·한 글자 단위로만 돈다(ReDoS 없음). 잠긴 구역에 걸린 고침은 건너뛰고 세어 알린다.

import { createDisclosure } from './disclosure';

export interface PreflightEdit {
  start: number;
  end: number;
  insert: string;
}

export type PreflightId =
  | 'blank-run'
  | 'trailing-space'
  | 'odd-space'
  | 'heading-space'
  | 'hard-wrap'
  | 'empty-section'
  | 'open-fence'
  | 'heading-skip'
  | 'empty-link';

export interface PreflightIssue {
  id: PreflightId;
  label: string;
  count: number;
  /** 첫 위치(보기 버튼이 커서를 옮긴다). */
  first: number;
  fixable: boolean;
  edits: PreflightEdit[];
}

export const PREFLIGHT_LABELS: Record<PreflightId, string> = {
  'blank-run': '빈 줄이 3줄 넘게 이어진 곳',
  'trailing-space': '줄 끝에 남은 공백',
  'odd-space': '보이지 않는 특수 공백(전각·줄바꿈 없는 공백·폭 없는 문자)',
  'heading-space': "'#' 뒤에 띄어쓰기가 없어 제목이 안 되는 줄",
  'hard-wrap': '문장 중간에서 끊긴 한글 줄',
  'empty-section': '본문 없이 바로 다음 제목이 오는 제목',
  'open-fence': '닫히지 않은 코드 블록(뒤 본문이 모두 코드로 찍혀요)',
  'heading-skip': '단계를 건너뛴 제목(예: # 다음 바로 ###)',
  'empty-link': '주소가 비어 눌러도 아무 데도 안 가는 링크·그림',
};

export const PREFLIGHT_MESSAGES = {
  CLEAN: '점검할 문제가 없어요.',
  FIXED: (n: number, skipped: number): string =>
    skipped > 0 ? `${n}곳을 고쳤어요. 잠긴 구역 ${skipped}곳은 건너뛰었어요.` : `${n}곳을 고쳤어요.`,
  NOTHING: '고칠 곳이 없어요.',
  ALL_LOCKED: (skipped: number): string => `잠긴 구역이라 ${skipped}곳 모두 건너뛰었어요.`,
} as const;

const ODD_SPACE = /[\u00A0\u3000\u2007\u202F]|[\u200B\uFEFF]/g;
const HANGUL_END = /[\uAC00-\uD7A3]$/;
const HANGUL_START = /^[\uAC00-\uD7A3]/;
const BLOCK_START = /^(?:#|>|[-*+] |\d+[.)] |\||```|~~~|\s)/;
const HEADING = /^(#{1,6}) /;
const EMPTY_LINK = /(!?)\[([^[\]\n]*)\]\([ \t]*\)/g;

interface Line {
  start: number;
  text: string;
}

function splitLines(text: string): Line[] {
  const out: Line[] = [];
  let pos = 0;
  for (const part of text.split('\n')) {
    out.push({ start: pos, text: part });
    pos += part.length + 1;
  }
  return out;
}

/** 원고를 점검해 문제 종류별로 돌려준다(없는 종류는 빼고). DOM 비의존. */
export function runPreflight(text: string): PreflightIssue[] {
  const lines = splitLines(text);
  const found: Record<PreflightId, PreflightEdit[]> = {
    'blank-run': [],
    'trailing-space': [],
    'odd-space': [],
    'heading-space': [],
    'hard-wrap': [],
    'empty-section': [],
    'open-fence': [],
    'heading-skip': [],
    'empty-link': [],
  };
  let fence = false;
  let fenceMarker = '```';
  let blankRunStart = -1;
  let blankCount = 0;
  let lastHeading: { level: number; at: number } | null = null;
  let bodySinceHeading = false;

  const closeBlankRun = (endLine: number): void => {
    if (blankCount > 3 && blankRunStart >= 0) {
      // 빈 줄 3줄 넘게 -> 빈 줄 1줄로. 첫 빈 줄의 끝부터 마지막 빈 줄의 끝까지 지운다.
      const keep = lines[blankRunStart];
      const last = lines[endLine - 1];
      found['blank-run'].push({ start: keep.start + keep.text.length, end: last.start + last.text.length, insert: '' });
    }
    blankRunStart = -1;
    blankCount = 0;
  };

  for (let i = 0; i < lines.length; i++) {
    const { start, text: t } = lines[i];
    // 0159: 여는 줄의 표시 길이(``` 3개 이상 또는 ~~~ 3개 이상)를 그대로 기억하고,
    // 같은 문자로 그 길이 이상이며 뒤에 공백만 있는 줄에서만 닫는다(CommonMark, LOW-1117-1).
    const fm = /^(`{3,}|~{3,})/.exec(t);
    let isFence = false;
    if (fm && !fence) {
      fenceMarker = fm[1];
      fence = true;
      isFence = true;
    } else if (
      fm &&
      fm[1][0] === fenceMarker[0] &&
      fm[1].length >= fenceMarker.length &&
      t.slice(fm[1].length).trim() === ''
    ) {
      fence = false;
      isFence = true;
    }
    const blank = t.trim() === '';
    if (blank && !fence) {
      if (blankRunStart < 0) blankRunStart = i;
      blankCount++;
    } else {
      closeBlankRun(i);
    }
    if (fence || isFence) {
      if (!blank) bodySinceHeading = true;
      continue;
    }

    // 특수 공백: 전각·NBSP류는 보통 공백으로, 폭 없는 문자는 지운다.
    ODD_SPACE.lastIndex = 0;
    for (let m = ODD_SPACE.exec(t); m; m = ODD_SPACE.exec(t)) {
      const zeroWidth = m[0] === '\u200B' || m[0] === '\uFEFF';
      found['odd-space'].push({ start: start + m.index, end: start + m.index + 1, insert: zeroWidth ? '' : ' ' });
    }

    // 줄 끝 공백: 마크다운 강제 줄바꿈(공백 정확히 2칸)은 그대로 둔다. 빈 줄의 공백도 지운다.
    let k = t.length;
    while (k > 0 && (t[k - 1] === ' ' || t[k - 1] === '\t')) k--;
    const trail = t.length - k;
    if (trail > 0 && !(trail === 2 && t.endsWith('  ') && k > 0)) {
      found['trailing-space'].push({ start: start + k, end: start + t.length, insert: '' });
    }

    // 0162: 주소가 빈 링크·그림 -> 글자(그림은 설명)만 남긴다. 앞쪽 백틱이 홀수면 인라인 코드 안이라 건너뛴다.
    EMPTY_LINK.lastIndex = 0;
    for (let m = EMPTY_LINK.exec(t); m; m = EMPTY_LINK.exec(t)) {
      let ticks = 0;
      for (let j = 0; j < m.index; j++) if (t[j] === '`') ticks++;
      if (ticks % 2 === 1) continue;
      found['empty-link'].push({ start: start + m.index, end: start + m.index + m[0].length, insert: m[2] });
    }

    // '#제목' -> '# 제목'
    const hs = /^(#{1,6})([^#\s])/.exec(t);
    if (hs) found['heading-space'].push({ start: start + hs[1].length, end: start + hs[1].length, insert: ' ' });

    // 본문 없는 제목: 제목 다음에 본문 없이 같은 수준 이상 제목이 오거나 글이 끝난다.
    const h = HEADING.exec(t) ?? (hs ? [hs[0], hs[1]] : null);
    if (h) {
      const level = h[1].length;
      if (lastHeading && level > lastHeading.level + 1) {
        found['heading-skip'].push({ start, end: start, insert: '' });
      }
      if (lastHeading && !bodySinceHeading && level <= lastHeading.level) {
        found['empty-section'].push({ start: lastHeading.at, end: lastHeading.at, insert: '' });
      }
      lastHeading = { level, at: start };
      bodySinceHeading = false;
    } else if (!blank) {
      bodySinceHeading = true;
    }

    // 끊긴 한글 줄: 한글로 끝난 본문 줄 바로 다음 줄이 한글로 시작하는 본문 줄이면 공백 하나로 잇는다.
    if (i + 1 < lines.length) {
      const next = lines[i + 1].text;
      const body = k > 0 ? t.slice(0, k) : t;
      if (
        !blank &&
        !BLOCK_START.test(t) &&
        HANGUL_END.test(body) &&
        HANGUL_START.test(next) &&
        !BLOCK_START.test(next)
      ) {
        found['hard-wrap'].push({ start: start + t.length, end: start + t.length + 1, insert: ' ' });
      }
    }
  }
  closeBlankRun(lines.length);
  // 0155: 글 끝까지 닫히지 않은 코드 블록 -> 끝에 여는 줄과 같은 표시(``` 또는 ~~~)로 닫는 줄을 붙인다.
  if (fence) {
    const end = text.length;
    found['open-fence'].push({ start: end, end, insert: (text.endsWith('\n') ? '' : '\n') + fenceMarker });
  }
  if (lastHeading && !bodySinceHeading) {
    found['empty-section'].push({ start: lastHeading.at, end: lastHeading.at, insert: '' });
  }

  const order: PreflightId[] = [
    'open-fence',
    'blank-run',
    'trailing-space',
    'odd-space',
    'heading-space',
    'hard-wrap',
    'empty-link',
    'empty-section',
    'heading-skip',
  ];
  const reportOnly = (id: PreflightId): boolean => id === 'empty-section' || id === 'heading-skip';
  const issues: PreflightIssue[] = [];
  for (const id of order) {
    const edits = found[id];
    if (edits.length === 0) continue;
    issues.push({
      id,
      label: PREFLIGHT_LABELS[id],
      count: edits.length,
      first: edits[0].start,
      fixable: !reportOnly(id),
      edits: reportOnly(id) ? [] : edits,
    });
  }
  return issues;
}

export interface PreflightFixResult {
  applied: number;
  skipped: number;
}

/**
 * 한 종류의 고침을 뒤에서 앞으로 적용한다(앞 위치가 밀리지 않게). 잠긴 곳은 건너뛴다.
 * 줄 끝 공백 고침과 끊긴 줄 잇기가 겹치지 않도록 종류별로 따로 적용하고, 적용 뒤에는 다시 점검한다.
 */
export function applyPreflightFix(
  issue: PreflightIssue,
  isLocked: (r: { start: number; end: number }) => boolean,
  applyEdit: (e: PreflightEdit) => boolean,
): PreflightFixResult {
  let applied = 0;
  let skipped = 0;
  const edits = [...issue.edits].sort((a, b) => b.start - a.start);
  for (const e of edits) {
    if (isLocked(e) || !applyEdit(e)) {
      skipped++;
      continue;
    }
    applied++;
  }
  return { applied, skipped };
}

export function fixMessage(r: PreflightFixResult): string {
  if (r.applied === 0 && r.skipped === 0) return PREFLIGHT_MESSAGES.NOTHING;
  if (r.applied === 0) return PREFLIGHT_MESSAGES.ALL_LOCKED(r.skipped);
  return PREFLIGHT_MESSAGES.FIXED(r.applied, r.skipped);
}

export interface PreflightPanelDeps {
  getText(): string;
  isLocked(r: { start: number; end: number }): boolean;
  applyEdit(e: PreflightEdit): boolean;
  /** 고침 묶음이 끝난 뒤 1회(재조판·다른 패널 갱신). */
  done(): void;
  jump(at: number): void;
  onStatus(msg: string): void;
}

export interface PreflightPanel {
  el: HTMLElement;
  refresh(): void;
}

export function createPreflightPanel(deps: PreflightPanelDeps): PreflightPanel {
  const { el, summary } = createDisclosure(document);
  el.className = 'rp-preflight';
  summary.textContent = '원고 점검';
  const status = document.createElement('p');
  status.className = 'rp-preflight-status';
  status.setAttribute('aria-live', 'polite');
  const list = document.createElement('ul');
  list.className = 'rp-preflight-list';
  const again = document.createElement('button');
  again.type = 'button';
  again.className = 'rp-preflight-btn';
  again.textContent = '다시 점검';
  el.append(summary, status, list, again);

  const refresh = (): void => {
    const issues = runPreflight(deps.getText());
    list.replaceChildren();
    status.textContent = issues.length === 0 ? PREFLIGHT_MESSAGES.CLEAN : `${issues.length}가지를 찾았어요.`;
    for (const issue of issues) {
      const li = document.createElement('li');
      li.className = 'rp-preflight-row';
      const text = document.createElement('span');
      text.textContent = `${issue.label} ${issue.count}곳`;
      const show = document.createElement('button');
      show.type = 'button';
      show.className = 'rp-preflight-btn';
      show.textContent = '보기';
      show.setAttribute('aria-label', `${issue.label} 첫 위치 보기`);
      show.addEventListener('click', () => deps.jump(issue.first));
      li.append(text, show);
      if (issue.fixable) {
        const fix = document.createElement('button');
        fix.type = 'button';
        fix.className = 'rp-preflight-btn';
        fix.textContent = '고치기';
        fix.setAttribute('aria-label', `${issue.label} 모두 고치기`);
        fix.addEventListener('click', () => {
          const r = applyPreflightFix(issue, deps.isLocked, deps.applyEdit);
          if (r.applied > 0) deps.done();
          refresh();
          deps.onStatus(fixMessage(r));
        });
        li.append(fix);
      }
      list.append(li);
    }
  };
  again.addEventListener('click', refresh);
  el.addEventListener('toggle', () => {
    if ((el as HTMLDetailsElement).open) refresh();
  });
  return { el, refresh };
}
