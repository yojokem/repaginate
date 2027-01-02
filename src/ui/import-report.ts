// 0141: 가져오기 품질 리포트(Craft식 누락 요약) + 제목 자동 인식 복구(Atticus 약점 보완).
// 무료 100% · 게이트 없음 · .rpage schema 0 · deps 0. 본문은 기기 밖으로 나가지 않는다(계산은 문자열만).
import { MAX_INPUT_BYTES } from '../core/transpile';

export interface ImportCounts {
  headings: number;
  tables: number;
  footnotes: number;
  images: number;
  listItems: number;
}

export interface ImportLoss {
  label: string;
  count: number;
}

export interface ImportSignals {
  /** 64 KiB 한도로 뒷부분이 잘렸는가 */
  truncated?: boolean;
  /** 주소 글자로만 옮긴 외부 연결 수 */
  externalLinks?: number;
  /** 본문 글만 옮기는 형식(.hwpx·.pptx·.hwp)인가: 그림·표 서식은 옮기지 않는다 */
  textOnly?: boolean;
}

export interface ImportReport {
  counts: ImportCounts;
  losses: ImportLoss[];
  /** 제목으로 보이는데 본문으로 들어온 줄 번호(0부터) */
  headingCandidates: number[];
}

export const IMPORT_REPORT_MESSAGES = {
  PROMOTED: (n: number): string => `제목 ${n}개를 바꿨어요.`,
  UNDONE: '제목 바꾸기를 되돌렸어요.',
  STALE: '본문이 바뀌어 되돌릴 수 없어요.',
  TOO_LARGE: '제목 표시를 더하면 64 KiB를 넘어서 바꾸지 않았어요.',
  NONE: '바꿀 제목 후보가 없어요.',
  LOCKED: '잠긴 구역이 있어 제목을 바꾸지 않았어요.',
} as const;

const FENCE = /^\s*(```|~~~)/;

export function countMarkdown(md: string): ImportCounts {
  const lines = md.split('\n');
  let headings = 0;
  let tables = 0;
  let footnotes = 0;
  let images = 0;
  let listItems = 0;
  let inFence = false;
  let inTable = false;
  for (const line of lines) {
    if (FENCE.test(line)) {
      inFence = !inFence;
      inTable = false;
      continue;
    }
    if (inFence) continue;
    if (/^#{1,6}\s+\S/.test(line)) headings += 1;
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (!inTable) tables += 1;
      inTable = true;
    } else {
      inTable = false;
    }
    if (/^\[\^[^\]]+\]:/.test(line)) footnotes += 1;
    // 0160 OBS-1114-1: .docx 가져오기는 각주를 인라인 ^[...]로 넣으므로 함께 센다(인라인 코드 안은 제외).
    footnotes += (line.replace(/`[^`]*`/g, '').match(/\^\[[^\]]+\]/g) ?? []).length;
    images += (line.match(/!\[[^\]]*\]\([^)]*\)/g) ?? []).length;
    if (/^\s*(?:[-*+]|\d+[.)])\s+\S/.test(line)) listItems += 1;
  }
  return { headings, tables, footnotes, images, listItems };
}

/** 서술형 종결어미(0146-2, OBS-1065-1·MED-1072-1). '…다'는 모두 제외, '요'는 정해진 앞글자만 제외해 '개요'·'필요' 통과. */
const SENTENCE_END = /(?:다|[아어여해에예지죠려워와봐세게네래데까돼줘나군든대고셔]요|[함음됨임])\.?$/;

/** 제목 줄이 몇 단계인지(# 개수). 후보가 아니면 0. */
export function headingLevelOf(line: string): number {
  const t = line.trim();
  if (t.length === 0 || t.length > 40) return 0;
  if (/^(#|[-*+>|]\s|!\[|\[\^)/.test(t)) return 0;
  const bold = /^\*\*([^*]+)\*\*$/.exec(t);
  if (bold) return /[.!?。:;,]$/.test(bold[1].trim()) ? 0 : 2;
  if (/[.!?。:;,…]$/.test(t) || SENTENCE_END.test(t)) return 0;
  if (/^제\s*\d+\s*[장편부]\s*\S?/.test(t)) return 1;
  if (/^제\s*\d+\s*절/.test(t)) return 2;
  if (/^(?:[IVX]+|[Ⅰ-Ⅻ])\.\s+\S/.test(t)) return 2;
  if (/^\d+\.\d+(?:\.\d+)?\.?\s+\S/.test(t)) return 3;
  if (/^\d+\.\s+\S/.test(t)) return 2;
  return 0;
}

export function findHeadingCandidates(md: string): number[] {
  const lines = md.split('\n');
  const out: number[] = [];
  let inFence = false;
  for (let i = 0; i < lines.length; i += 1) {
    if (FENCE.test(lines[i])) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const prevBlank = i === 0 || lines[i - 1].trim() === '';
    const nextBlank = i === lines.length - 1 || lines[i + 1].trim() === '';
    if (!prevBlank || !nextBlank) continue; // 홀로 선 줄만(번호 목록과 구분)
    if (headingLevelOf(lines[i]) > 0) out.push(i);
  }
  return out;
}

export function promoteHeadings(md: string, lineIdx: readonly number[]): string {
  const lines = md.split('\n');
  for (const i of lineIdx) {
    const level = headingLevelOf(lines[i] ?? '');
    if (level === 0) continue;
    const t = lines[i].trim();
    const bold = /^\*\*([^*]+)\*\*$/.exec(t);
    lines[i] = `${'#'.repeat(level)} ${bold ? bold[1].trim() : t}`;
  }
  return lines.join('\n');
}

export function buildImportReport(md: string, signals: ImportSignals = {}): ImportReport {
  const losses: ImportLoss[] = [];
  if (signals.truncated) losses.push({ label: '64 KiB를 넘는 뒷부분', count: 1 });
  if ((signals.externalLinks ?? 0) > 0) losses.push({ label: '외부 연결(주소 글자만 옮김)', count: signals.externalLinks ?? 0 });
  return { counts: countMarkdown(md), losses, headingCandidates: findHeadingCandidates(md) };
}

export function reportSummary(r: ImportReport, signals: ImportSignals = {}): string {
  const c = r.counts;
  const lossN = r.losses.reduce((a, l) => a + l.count, 0);
  const base = `제목 ${c.headings}개 · 표 ${c.tables}개 · 각주 ${c.footnotes}개 · 그림 ${c.images}개 · 목록 ${c.listItems}줄 옮김`;
  const tail = signals.textOnly ? ' · 그림·글꼴 서식은 옮기지 않음' : '';
  return `${base} · 누락 ${lossN}건${tail}`;
}

export interface ImportReportDeps {
  getText(): string;
  setText(text: string): void;
  /** 잠긴 구역 등으로 새 본문을 쓰면 안 되면 false. 없으면 늘 허용. */
  canSetText?(next: string): boolean;
}

/** DOM 없이 시험 가능한 제목 복구 컨트롤러(되돌리기 1스텝). */
export function createImportReportController(deps: ImportReportDeps) {
  let report: ImportReport | null = null;
  let undo: { before: string; after: string } | null = null;
  return {
    show(md: string, signals: ImportSignals = {}): ImportReport {
      report = buildImportReport(md, signals);
      undo = null;
      return report;
    },
    report: (): ImportReport | null => report,
    canUndo: (): boolean => undo !== null,
    clear(): void {
      report = null;
      undo = null;
    },
    promote(): string {
      const before = deps.getText();
      const idx = findHeadingCandidates(before);
      if (idx.length === 0) return IMPORT_REPORT_MESSAGES.NONE;
      const after = promoteHeadings(before, idx);
      if (new TextEncoder().encode(after).byteLength > MAX_INPUT_BYTES) return IMPORT_REPORT_MESSAGES.TOO_LARGE;
      if (deps.canSetText && !deps.canSetText(after)) return IMPORT_REPORT_MESSAGES.LOCKED;
      deps.setText(after);
      undo = { before, after };
      if (report) report = { ...report, counts: countMarkdown(after), headingCandidates: [] };
      return IMPORT_REPORT_MESSAGES.PROMOTED(idx.length);
    },
    undo(): string {
      if (!undo) return IMPORT_REPORT_MESSAGES.STALE;
      if (deps.getText() !== undo.after) {
        undo = null;
        return IMPORT_REPORT_MESSAGES.STALE;
      }
      if (deps.canSetText && !deps.canSetText(undo.before)) return IMPORT_REPORT_MESSAGES.LOCKED;
      deps.setText(undo.before);
      const before = undo.before;
      undo = null;
      if (report) report = { ...report, counts: countMarkdown(before), headingCandidates: findHeadingCandidates(before) };
      return IMPORT_REPORT_MESSAGES.UNDONE;
    },
  };
}

export type ImportReportController = ReturnType<typeof createImportReportController>;

/** 0141 패널 DOM: 요약 1줄 + 누락 목록 + [제목 N개로 바꾸기] · [되돌리기] · [닫기]. textContent만 쓴다(XSS 0). */
export function createImportReportPanel(ctl: ImportReportController, opts: { onStatus(msg: string): void; onChange(): void }) {
  const el = document.createElement('section');
  el.className = 'rp-import-report';
  el.setAttribute('aria-label', '가져오기 요약');
  el.hidden = true;
  let lastSignals: ImportSignals = {};

  function render(): void {
    el.replaceChildren();
    const r = ctl.report();
    if (!r) {
      el.hidden = true;
      return;
    }
    const sum = document.createElement('p');
    sum.className = 'rp-import-report-sum';
    sum.textContent = reportSummary(r, lastSignals);
    el.append(sum);
    if (r.losses.length > 0) {
      const ul = document.createElement('ul');
      for (const l of r.losses) {
        const li = document.createElement('li');
        li.textContent = `${l.label} ${l.count}건`;
        ul.append(li);
      }
      el.append(ul);
    }
    const row = document.createElement('div');
    row.className = 'rp-import-report-row';
    if (r.headingCandidates.length > 0) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = `제목 ${r.headingCandidates.length}개로 바꾸기`;
      b.addEventListener('click', () => {
        opts.onStatus(ctl.promote());
        opts.onChange();
        render();
      });
      row.append(b);
    }
    if (ctl.canUndo()) {
      const u = document.createElement('button');
      u.type = 'button';
      u.textContent = '되돌리기';
      u.addEventListener('click', () => {
        opts.onStatus(ctl.undo());
        opts.onChange();
        render();
      });
      row.append(u);
    }
    const x = document.createElement('button');
    x.type = 'button';
    x.textContent = '닫기';
    x.addEventListener('click', () => {
      ctl.clear();
      render();
    });
    row.append(x);
    el.append(row);
    el.hidden = false;
  }

  return {
    el,
    /** 누락 0건 · 제목 후보 0개면 패널을 띄우지 않고 요약 1줄을 돌려준다(조용히 끝). */
    show(md: string, signals: ImportSignals = {}): string | null {
      lastSignals = signals;
      const r = ctl.show(md, signals);
      if (r.losses.length === 0 && r.headingCandidates.length === 0) {
        ctl.clear();
        render();
        return reportSummary(r, signals);
      }
      render();
      return null;
    },
    hide(): void {
      ctl.clear();
      render();
    },
  };
}
