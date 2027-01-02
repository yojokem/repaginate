import { normalizePaste, normalizePasteMarkdown } from '../normalizePaste';

// 84-클로드B C1: 64 KiB 정확 경계 — 65,536 B 통과 / 65,537 B 차단
export const MAX_INPUT_BYTES = 65_536;

const SAFE_URL_RE = /^(https?:\/\/|mailto:)/i;

function escapeTypstText(s: string): string {
  // 100-클로드B F1~F5: 짝 없는 대괄호(F1)·홑 백틱(F2)·물결표(F7)와 줄 주석 `//`(F5)까지 이스케이프.
  // 인라인 코드는 formatInline에서 먼저 분리하므로 여기 도달한 백틱은 모두 짝 없는 백틱이다.
  return s.replace(/([\\#$@<>_*\[\]`~])/g, '\\$1').replace(/\/\//g, '\\/\\/');
}

const TOKEN_ANY_RE = /\u0000TOK\d+\u0000/;
const TOKEN_GLOBAL_RE = /\u0000TOK(\d+)\u0000/g;
const MAX_RESTORE_DEPTH = 16; // N1: 중첩 강조·강조 안 링크 펼침 상한(무한 루프 방지 가드)

// 102-클로드B N1·F8: 바깥 토큰 안에 갇힌 안쪽 자리표시자(\u0000TOK n\u0000)를 다단으로 복원한다.
// 단일 replace 1회로는 `**[링크](url)**` → `#strong[\u0000TOK0\u0000]` 안쪽 토큰이 남아 NUL이 출력에 새므로
// 더 이상 펼칠 토큰이 없을 때까지 반복한다(펼침 불가 시 break, 상한 도달 시 잔여 자리표시자 제거).
function restoreTokens(s: string, tokens: string[]): string {
  let out = s;
  for (let depth = 0; depth < MAX_RESTORE_DEPTH && TOKEN_ANY_RE.test(out); depth++) {
    const next = out.replace(TOKEN_GLOBAL_RE, (_, idx: string) => tokens[Number(idx)] ?? '');
    if (next === out) break; // 자리표시자가 더 펼쳐지지 않으면 종료
    out = next;
  }
  return out.replace(TOKEN_GLOBAL_RE, ''); // 미복원 잔여 자리표시자는 NUL 누출 방지를 위해 제거
}

// LOW-978-1·978-2: 각주 `^[...]`는 코드 분할보다 먼저 뽑는다. 안쪽에는 인라인 코드(`...`, 안의 `]` 포함)와
// 한 겹의 짝 맞는 대괄호(링크 라벨·안쪽 `^[..]`)를 허용한다. 앞쪽 대안이 코드 스팬이라 코드 안의 `^[`는 각주를 열지 않는다.
// 대안 4개(백틱·백슬래시·여는 대괄호·그 밖)는 첫 글자가 서로 달라 역추적이 겹치지 않는다.
const ESC_LB = '(?<=(?:^|[^\\\\])(?:\\\\\\\\)*)';
const CODE_OR_FOOTNOTE_RE = new RegExp(
  `(${ESC_LB}\`[^\`]+\`)|${ESC_LB}\\^\\[((?:\`[^\`]*\`|\\\\.|\\[(?:\\\\.|[^\\]\\\\])*\\]|[^\\[\\]\\\\\`])+)\\]`,
  'g',
);
const NOTE_TOKEN_RE = /\u0000FN(\d+)\u0000/g;

function formatInline(raw: string, inNote = false): string {
  // 0114 878: 무료 각주 `^[각주 내용]` → #footnote[...]. 이스케이프된 `\^`는 열지 않고, 안쪽은 본문과 같은 인라인 규칙으로 바꾼다.
  // LOW-978-2: 각주 안의 각주는 중첩하지 않고 글자 그대로(`^\[..\]`) 남긴다(Typst 중첩 각주 실측 전).
  const notes: string[] = [];
  const pre = raw.replace(CODE_OR_FOOTNOTE_RE, (m: string, code: string | undefined, note: string | undefined) => {
    if (code !== undefined || note === undefined) return m; // 인라인 코드는 원문 그대로 아래 분할로 넘긴다
    notes.push(inNote ? `^${escapeTypstText('[')}${formatInline(note, true)}${escapeTypstText(']')}` : `#footnote[${formatInline(note, true)}]`);
    return `\u0000FN${notes.length - 1}\u0000`;
  });
  // 1) 인라인 코드(`...`)를 먼저 분리해 내부 문자 무이스케이프 보존 (#270-3)
  // 371-클로드B §3: 백슬래시 홀수 개 뒤 백틱(이스케이프된 백틱)은 코드 스팬을 열지 않는다.
  const parts = pre.split(/((?<=(?:^|[^\\])(?:\\\\)*)`[^`]+`)/g);
  const body = parts
    .map((seg, i) => {
      if (i % 2 === 1) return seg; // 인라인 코드 원문 유지
      const tokens: string[] = [];
      let out = seg;
      // 2) 링크 [label](url) 스킴 화이트리스트 검증 (#270-6)
      // 371-클로드B §3: 이스케이프된 `\[`는 링크를 열지 않고, 라벨 안 `\]`는 라벨을 닫지 않는다.
      out = out.replace(/(?<=(?:^|[^\\])(?:\\\\)*)\[((?:\\.|[^\]\\])+)\]\(([^)]+)\)/g, (_, label: string, url: string) => {
        // 100-클로드B F4: URL 안의 백슬래시는 Typst 문자열 종료 따옴표를 이스케이프해 컴파일이 깨지므로 %5C로 인코딩
        const cleanUrl = url.trim().replace(/\\/g, '%5C').replace(/"/g, '%22');
        // LOW-371-2: 라벨 안 CommonMark 이스케이프도 본문과 같이 소비한다.
        const safeLabel = escapeTypstText(label.replace(/\\([!-\/:-@\[-`{-~])/g, '$1'));
        if (!SAFE_URL_RE.test(cleanUrl)) return safeLabel;
        return `#link("${cleanUrl}")[${safeLabel}]`;
      });
      // 3) CJK+괄호 경계 안전 #strong[] / #emph[] 변환 (#270-2)
      out = out.replace(/#link\("[^"]+"\)\[(?:\\.|[^\]\\])+\]/g, (m) => { // 이스케이프된 라벨 `\]` 허용(LOW-371-2)
        tokens.push(m);
        return `\u0000TOK${tokens.length - 1}\u0000`;
      });
      // 351-클로드B LOW-351-1: 줄 중간 CommonMark 이스케이프(백슬래시+ASCII 기호)도 줄머리와 같이 백슬래시를 소비하고
      // 기호 1자를 리터럴로 낸다. 링크 변환 뒤에 두어 URL 문자열 안 백슬래시(%5C 인코딩 경로)는 건드리지 않는다.
      out = out.replace(/\\([!-\/:-@\[-`{-~])/g, (_, ch: string) => {
        tokens.push(escapeTypstText(ch));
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
      return restoreTokens(out, tokens); // N1: 다단 복원(단일 패스로는 중첩 토큰이 남는다)
    })
    .join('');
  return body.replace(NOTE_TOKEN_RE, (_, idx: string) => notes[Number(idx)] ?? ''); // 미복원 자리표시자는 NUL 누출 방지로 제거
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

/** 298 #4 P1 수동 쪽 나눔 마커: `<!-- pagebreak -->` 또는 `\\newpage` (앞뒤 공백만 허용) */
export const PAGEBREAK_LINE = /^\s*(?:<!--\s*pagebreak\s*-->|\\newpage)\s*$/;

const QUOTE_LINE = /^\s{0,3}>\s?(.*)$/;

export function markdownToTypst(rawInput: string): string {
  // 84-클로드B C1: 바이트 상한은 펜스 구분 없이 전체 입력 기준으로 계산한다(기존 유지).
  // 1단계 normalizePaste(한글 구간 NFC · U+2500→U+2014 · NBSP 보존)는 아래 2단계에서
  // 코드 펜스 밖 줄에만 적용된다(102-클로드B N2: 펜스 안 원문 보존).
  const byteLen = new TextEncoder().encode(normalizePaste(rawInput)).byteLength;
  if (byteLen > MAX_INPUT_BYTES) {
    throw new Error('INPUT_TOO_LARGE'); // #267 ERROR_CATALOG 직결 (65,537 B 차단)
  }
  // 1·2단계 정규화 — normalizePasteMarkdown이 펜스 밖만 1단계 normalizePaste 포함해 처리한다.
  const normalized = normalizePasteMarkdown(rawInput);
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
    // 298 #4 P1: 펜스 밖, 줄 전체가 정확히 마커일 때만 수동 쪽 나눔 (305 \\newpage 별칭). 수평선보다 먼저 검사.
    if (PAGEBREAK_LINE.test(line)) {
      out.push('#pagebreak(weak: true)');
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
    // 0037: 인용 줄 `> 글`(툴바 인용 · 노션 클리너 콜아웃) → 블록 인용.
    // 0039 (537 요청): 이어진 `>` 줄은 인용 1개로 묶는다. 본문과 같은 규칙(줄바꿈 = 띄어쓰기, 빈 `>` 줄 = 문단 나눔).
    if (QUOTE_LINE.test(line)) {
      const body: string[] = [];
      while (i < lines.length && QUOTE_LINE.test(lines[i])) {
        const t = lines[i].replace(QUOTE_LINE, '$1');
        body.push(t.trim() === '' ? '' : formatInline(t));
        i++;
      }
      i--;
      while (body.length && body[0] === '') body.shift();
      while (body.length && body[body.length - 1] === '') body.pop();
      if (body.length) out.push(`#quote(block: true)[${body.join('\n')}]`);
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      out.push(`${'='.repeat(heading[1].length)} ${formatInline(heading[2])}`);
      continue;
    }
    const task = line.match(/^(\s*)[-*+]\s+\[([ xX])\]\s+(.*)$/);
    if (task) {
      // 0197: ☑·☐(U+2611·2610)는 PDF 글꼴에 없어 빈 네모로 찍혔다(라이브 확인). 글꼴에 있는 ■·□를 쓴다.
      const box = task[2].toLowerCase() === 'x' ? '■' : '□';
      out.push(`${task[1]}- ${box} ${formatInline(task[3])}`); // 체크박스 (#270-4)
      continue;
    }
    const bullet = line.match(/^(\s*)[-*+]\s+(.*)$/); // 112-클로드B R5: CommonMark + 불릿 지원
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
    // 104-클로드B N5: 일반 평문 줄 첫 글자 = / + 가 Typst 제목·목록 마커로 오인되지 않게 이스케이프
    if (line.trim() === '') {
      out.push('');
      continue;
    }
    // 348-클로드B MED-348-1: 줄 첫머리 CommonMark 이스케이프(`\#`, `\<`, `\\` 등 백슬래시+ASCII 기호)는
    // 백슬래시를 소비하고 그 기호를 Typst 이스케이프 리터럴 1자로 낸다(이중 이스케이프로 백슬래시가 보이던 문제).
    const cmEsc = line.match(/^(\s*)\\([!-\/:-@\[-`{-~])(.*)$/);
    if (cmEsc) {
      out.push(`${cmEsc[1]}\\${cmEsc[2]}${formatInline(cmEsc[3])}`);
      continue;
    }
    // 같은 취지: `1\. 항목`(번호 목록 방지 이스케이프) → 숫자 + Typst 이스케이프 `\.`
    const cmNum = line.match(/^(\s*)(\d+)\\([.)])(.*)$/);
    if (cmNum) {
      out.push(`${cmNum[1]}${cmNum[2]}\\${cmNum[3]}${formatInline(cmNum[4])}`);
      continue;
    }
    {
      const marker = line.match(/^(\s*)([=+])(.*)$/);
      out.push(marker ? `${marker[1]}\\${marker[2]}${formatInline(marker[3])}` : formatInline(line));
    }
  }
  if (inFence) {
    out.push('```'); // 100-클로드B F3: 닫히지 않은 코드 펜스는 출력 끝에서 자동으로 닫는다
  }
  return out.join('\n');
}
