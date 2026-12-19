import { normalizePaste, normalizePasteMarkdown } from '../normalizePaste';

// 84-클로드B C1: 64 KiB 정확 경계 — 65,536 B 통과 / 65,537 B 차단
export const MAX_INPUT_BYTES = 65_536;

const SAFE_URL_RE = /^(https?:\/\/|mailto:)/i;

function escapeTypstText(s: string): string {
  // 100-클로드B F1~F5: 짝 없는 대괄호(F1)·홑 백틱(F2)·물결표(F7)와 줄 주석 `//`(F5)까지 이스케이프.
  // 인라인 코드는 formatInline에서 먼저 분리하므로 여기 도달한 백틱은 모두 짝 없는 백틱이다.
  return s.replace(/([\\#$@<>_*\[\]`~])/g, '\\$1').replace(/\/\//g, '\\/\\/');
}

function formatInline(raw: string): string {
  // 1) 인라인 코드(`...`)를 먼저 분리해 내부 문자 무이스케이프 보존 (#270-3)
  const parts = raw.split(/(`[^`]+`)/g);
  return parts
    .map((seg, i) => {
      if (i % 2 === 1) return seg; // 인라인 코드 원문 유지
      // 2) 링크 [label](url) 스킴 화이트리스트 검증 (#270-6)
      let out = seg.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label: string, url: string) => {
        // 100-클로드B F4: URL 안의 백슬래시는 Typst 문자열 종료 따옴표를 이스케이프해 컴파일이 깨지므로 %5C로 인코딩
        const cleanUrl = url.trim().replace(/\\/g, '%5C').replace(/"/g, '%22');
        const safeLabel = escapeTypstText(label);
        if (!SAFE_URL_RE.test(cleanUrl)) return safeLabel;
        return `#link("${cleanUrl}")[${safeLabel}]`;
      });
      // 3) CJK+괄호 경계 안전 #strong[] / #emph[] 변환 (#270-2)
      const tokens: string[] = [];
      out = out.replace(/#link\("[^"]+"\)\[[^\]]+\]/g, (m) => {
        tokens.push(m);
        return `\u0000TOK${tokens.length - 1}\u0000`;
      });
      out = out.replace(/\*\*([^*]+)\*\*/g, (_, inner: string) => {
        tokens.push(`#strong[${escapeTypstText(inner)}]`);
        return `\u0000TOK${tokens.length - 1}\u0000`;
      });
      out = out.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, (_, inner: string) => {
        tokens.push(`#emph[${escapeTypstText(inner)}]`);
        return `\u0000TOK${tokens.length - 1}\u0000`;
      });
      out = escapeTypstText(out);
      return out.replace(/\u0000TOK(\d+)\u0000/g, (_, idx: string) => tokens[Number(idx)]);
    })
    .join('');
}

function emitTable(lines: string[]): string {
  const splitRow = (l: string) =>
    l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  const header = splitRow(lines[0]);
  const cols = Math.max(1, header.length);
  const bodyLines = lines.slice(2); // 구분선(---) 제외
  const cells: string[] = header.map((h) => `[#strong[${formatInline(h)}]]`);
  for (const rowLine of bodyLines) {
    const row = splitRow(rowLine);
    for (let c = 0; c < cols; c++) {
      cells.push(`[${formatInline(row[c] ?? '')}]`); // 불균형 행 빈 셀 패딩 (#270-7)
    }
  }
  return `#table(\n  columns: ${cols},\n  stroke: 0.5pt + luma(190),\n  inset: 5pt,\n  ${cells.join(', ')}\n)`;
}

export function markdownToTypst(rawInput: string): string {
  // 1단계: 문자 단위 정규화 (한글 구간 NFC · U+2500→U+2014 · NBSP 보존) (#243 CB4-a ②안)
  const charNormalized = normalizePaste(rawInput);
  const byteLen = new TextEncoder().encode(charNormalized).byteLength;
  if (byteLen > MAX_INPUT_BYTES) {
    throw new Error('INPUT_TOO_LARGE'); // #267 ERROR_CATALOG 직결 (65,537 B 차단)
  }
  // 2단계: 블록/마크다운 단위 정규화 (#281 이식분)
  const normalized = normalizePasteMarkdown(charNormalized);
  const lines = normalized.split('\n');
  const out: string[] = [];
  let inFence = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trimStart().startsWith('```')) {
      inFence = !inFence;
      out.push(line);
      continue;
    }
    if (inFence) {
      out.push(line); // 펜스 코드 내부 원문 보존 (#270-3)
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      out.push('#line(length: 100%, stroke: 0.5pt + luma(200))'); // 수평선 (#270-5)
      continue;
    }
    // 마크다운 표 블록 감지
    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      const tbl: string[] = [line, lines[i + 1]];
      i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        tbl.push(lines[i]);
        i++;
      }
      i--;
      out.push(emitTable(tbl));
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      out.push(`${'='.repeat(heading[1].length)} ${formatInline(heading[2])}`);
      continue;
    }
    const task = line.match(/^(\s*)[-*]\s+\[([ xX])\]\s+(.*)$/);
    if (task) {
      const box = task[2].toLowerCase() === 'x' ? '☑' : '☐';
      out.push(`${task[1]}- ${box} ${formatInline(task[3])}`); // 체크박스 (#270-4)
      continue;
    }
    const bullet = line.match(/^(\s*)[-*]\s+(.*)$/);
    if (bullet) {
      // 들여쓰기 계층 유지 (#270-8)
      out.push(`${bullet[1]}- ${formatInline(bullet[2])}`);
      continue;
    }
    const ordered = line.match(/^(\s*)\d+\.\s+(.*)$/);
    if (ordered) {
      out.push(`${ordered[1]}+ ${formatInline(ordered[2])}`);
      continue;
    }
    out.push(line.trim() === '' ? '' : formatInline(line));
  }
  if (inFence) {
    out.push('```'); // 100-클로드B F3: 닫히지 않은 코드 펜스는 출력 끝에서 자동으로 닫는다
  }
  return out.join('\n');
}
