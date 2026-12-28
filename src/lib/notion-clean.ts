// 314-피클 §3-② · 309 §3 · 310 §3 · 311 §5 — 노션 깨짐 클리너 (순수 함수, 의존성 0).
// 조건: ① 코드 펜스 내부 원문 보존(#270-3) ② 32자리 16진수 제거는 노션 링크/파일명 패턴에만
// ③ <details>/<summary>·<aside> 콜아웃은 Markdown으로만 변환(HTML 재출력 0)
// ④ normalizePasteMarkdown 시그니처 무변경 — 건수는 countPasteFixes()로 분리, 0건이면 미노출.

const FENCE_LINE = /^\s*```/;
// 노션 내보내기 파일명/링크 꼬리: 공백(또는 %20) + 32자리 소문자 16진수, 뒤에 확장자 또는 경로 구분자.
const NOTION_ID_IN_TARGET = /(?:%20| )[0-9a-f]{32}(?=(?:\.[A-Za-z0-9]{1,5})?(?:[/#?)]|$))/g;
const LINK_TARGET = /(\]\()([^)\s]+)(\))/g;
const BARE_NOTION_FILE = /^(.+?) [0-9a-f]{32}(\.(?:md|csv|html))$/;

export type NotionFix = 'notion_id' | 'details' | 'callout';
export interface NotionCleanResult {
  markdown: string;
  fixes: Record<NotionFix, number>;
}

function stripTags(s: string): string {
  return s.replace(/<[^>]*>/g, '').trim();
}

/** 노션 복붙/내보내기 잔재 정리. 멱등. HTML을 새로 출력하지 않는다. */
export function cleanNotionMarkdown(input: string): NotionCleanResult {
  const fixes: Record<NotionFix, number> = { notion_id: 0, details: 0, callout: 0 };
  const lines = input.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let inFence = false;
  let inCallout = false;

  for (const line of lines) {
    if (FENCE_LINE.test(line)) {
      inFence = !inFence;
      out.push(line);
      continue;
    }
    if (inFence) {
      out.push(line);
      continue;
    }

    let l = line;

    // ② 링크 대상 안의 노션 ID만 제거
    l = l.replace(LINK_TARGET, (_m, a: string, target: string, b: string) => {
      const cleaned = target.replace(NOTION_ID_IN_TARGET, () => {
        fixes.notion_id++;
        return '';
      });
      return a + cleaned + b;
    });
    // 줄 전체가 노션 파일명인 경우(첨부 목록 등)
    const bare = l.match(BARE_NOTION_FILE);
    if (bare && !/[\[\]()]/.test(l)) {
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
    if (/^\s*<aside[^>]*>\s*$/i.test(l)) {
      fixes.callout++;
      inCallout = true;
      continue;
    }
    if (inCallout && /^\s*<\/aside>\s*$/i.test(l)) {
      inCallout = false;
      continue;
    }
    if (inCallout) {
      const body = stripTags(l);
      out.push(body ? `> ${body}` : '>');
      continue;
    }

    out.push(l);
  }
  return { markdown: out.join('\n'), fixes };
}

/** 실제 처리 건수 합계. 0이면 UI는 표시하지 않는다. */
export function countPasteFixes(input: string): number {
  const { fixes } = cleanNotionMarkdown(input);
  return fixes.notion_id + fixes.details + fixes.callout;
}
