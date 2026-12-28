// 314-피클 §3-② · 309 §3 · 310 §3 · 311 §5 — 노션 깨짐 클리너 (순수 함수, 의존성 0).
// 조건: ① 코드 펜스 내부 원문 보존(#270-3) ② 32자리 16진수 제거는 노션 링크/파일명 패턴에만
// ③ <details>/<summary>·<aside> 콜아웃은 Markdown으로만 변환(HTML 재출력 0)
// ④ normalizePasteMarkdown 시그니처 무변경 — 건수는 countPasteFixes()로 분리, 0건이면 미노출.

// ``` 와 ~~~ 모두 인식. 닫는 펜스는 여는 펜스와 같은 문자·같거나 긴 길이만(MED-319-1).
const FENCE_LINE = /^\s*(`{3,}|~{3,})/;
// 노션 내보내기 파일명/링크 꼬리: 공백(또는 %20) + 32자리 소문자 16진수, 뒤에 확장자 또는 경로 구분자.
const NOTION_ID_IN_TARGET = /(?:%20| )[0-9a-f]{32}(?=(?:\.[A-Za-z0-9]{1,5})?(?:[/#?)]|$))/g;
const LINK_TARGET = /(\]\()([^)\s]+)(\))/g;
const BARE_NOTION_FILE = /^(.+?) [0-9a-f]{32}(\.(?:md|csv|html))$/;

export type NotionFix = 'notion_id' | 'details' | 'callout';
export interface NotionCleanResult {
  markdown: string;
  fixes: Record<NotionFix, number>;
}

/** 인라인 코드(`…`) 구간은 그대로 두고 나머지에만 f 적용(LOW-319-2). */
function outsideInlineCode(s: string, f: (part: string) => string): string {
  const re = /(`+)[\s\S]*?\1/g;
  let last = 0;
  let res = '';
  for (const m of s.matchAll(re)) {
    res += f(s.slice(last, m.index)) + m[0];
    last = (m.index ?? 0) + m[0].length;
  }
  return res + f(s.slice(last));
}

function stripTags(s: string): string {
  return s.replace(/<[^>]*>/g, '').trim();
}

/** 노션 복붙/내보내기 잔재 정리. 멱등. HTML을 새로 출력하지 않는다. */
export function cleanNotionMarkdown(input: string): NotionCleanResult {
  const fixes: Record<NotionFix, number> = { notion_id: 0, details: 0, callout: 0 };
  const lines = input.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let fence: string | null = null; // 여는 펜스 문자열(``` 또는 ~~~, 길이 포함)
  let inCallout = false;
  let calloutStart = -1; // out 안 콜아웃 시작 위치
  let calloutRaw: string[] = []; // 미종결 시 원문 복귀용(LOW-319-3)

  for (const line of lines) {
    const fm = line.match(FENCE_LINE);
    if (fm) {
      const mark = fm[1];
      if (fence === null) {
        fence = mark;
      } else if (mark[0] === fence[0] && mark.length >= fence.length && line.trim() === mark) {
        fence = null;
      }
      out.push(line);
      continue;
    }
    if (fence !== null) {
      out.push(line);
      continue;
    }

    let l = line;

    // ② 링크 대상 안의 노션 ID만 제거(인라인 코드 밖에서만)
    l = outsideInlineCode(l, (part) =>
      part.replace(LINK_TARGET, (_m, a: string, target: string, b: string) => {
        const cleaned = target.replace(NOTION_ID_IN_TARGET, () => {
          fixes.notion_id++;
          return '';
        });
        return a + cleaned + b;
      }),
    );
    // 줄 전체가 노션 파일명인 경우(첨부 목록 등)
    const bare = l.match(BARE_NOTION_FILE);
    if (bare && !/[\[\]()`]/.test(l)) {
      fixes.notion_id++;
      l = bare[1] + bare[2];
    }

    // ③ <details>/<summary> → 굵은 제목 줄
    if (/^\s*<\/?details[^>]*>\s*$/i.test(l)) {
      if (/^\s*<details/i.test(l)) fixes.details++;
      continue;
    }
    const sum = l.match(/^\s*<summary[^>]*>(.*?)<\/summary>\s*$/i);
    if (sum) {
      const title = stripTags(sum[1]);
      out.push(title ? `**${title}**` : '');
      continue;
    }

    // ③ <aside> 콜아웃 → 인용 블록
    const one = l.match(/^\s*<aside[^>]*>(.*?)<\/aside>\s*$/i);
    if (one) {
      fixes.callout++;
      const body = stripTags(one[1]);
      if (body) out.push(`> ${body}`);
      continue;
    }
    if (!inCallout && /^\s*<aside[^>]*>\s*$/i.test(l)) {
      fixes.callout++;
      inCallout = true;
      calloutStart = out.length;
      calloutRaw = [l];
      continue;
    }
    if (inCallout && /^\s*<\/aside>\s*$/i.test(l)) {
      inCallout = false;
      calloutRaw = [];
      continue;
    }
    if (inCallout) {
      calloutRaw.push(l);
      const body = stripTags(l);
      out.push(body ? `> ${body}` : '>');
      continue;
    }

    out.push(l);
  }
  if (inCallout) {
    // 닫히지 않은 <aside>: 변환을 되돌리고 원문(링크 정리분만 반영) 유지
    out.splice(calloutStart, out.length - calloutStart, ...calloutRaw);
    fixes.callout--;
  }
  return { markdown: out.join('\n'), fixes };
}

/** 실제 처리 건수 합계. 0이면 UI는 표시하지 않는다.
 *  이미 얻은 결과를 넘기면 재변환하지 않는다(LOW-319-4). */
export function countPasteFixes(input: string | NotionCleanResult): number {
  const { fixes } = typeof input === 'string' ? cleanNotionMarkdown(input) : input;
  return fixes.notion_id + fixes.details + fixes.callout;
}
