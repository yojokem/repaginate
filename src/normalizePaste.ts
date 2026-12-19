// CB4-a ②안 (71-피클 확정): 한글 음절·자모 구간만 NFC로 합치고, 호환 한자(U+F900~FAFF)
// 등 나머지 문자는 코드포인트 원형을 보존한다. 근거: 73-클로드B §2, 69-클로드B §2 보완 1,
// 68-클로드 §4-2, 54-피클 §2(U+2500 → U+2014).
//
// 왜 전체 NFC가 아니라 구간 NFC인가:
//   '樂'.normalize('NFC')는 호환 한자 U+F95C를 통합 한자 U+6A02로 바꾼다.
//   공문서·법령 붙여넣기에서 원문 코드포인트가 달라지고 글꼴에 따라 자형도 바뀐다.
const HANGUL_RUN = /[\u1100-\u11FF\uA960-\uA97F\uD7B0-\uD7FF\uAC00-\uD7A3]+/g;

/** 붙여넣기 텍스트를 조판 입력으로 정규화한다(멱등). */
export function normalizePaste(s: string): string {
  return s
    .replace(HANGUL_RUN, (m) => m.normalize('NFC'))
    .replace(/\u2500/g, '\u2014'); // 54-피클 §2 (a)안: ─ → —
}

// P1 백로그(12/18 이후 결정, 63-피클 §1-4): U+2501·U+2502, ㈜(U+3231), ≒(U+2252),
// ⑴(U+2474), ㉮(U+326E)는 Pretendard 원본에 없어 두부가 된다 → 확장 치환표로 처리 예정.

const ZERO_WIDTH = /[\u200B\uFEFF]/g;
const FENCE_LINE = /^\s*```/;

/**
 * 2단계(블록/마크다운 단위) 붙여넣기 정규화 — 17-2 #281 이식분.
 *
 * 1단계 `normalizePaste`(한글 구간 NFC·U+2500→U+2014·NBSP/공문서 기호 보존)를 그대로 통과시킨 뒤
 * 노션·구글독스·한글·ChatGPT 복붙에서 섞여 들어오는 블록 오염만 정리한다.
 *   - CRLF/CR → LF
 *   - ZWSP(U+200B)·BOM(U+FEFF) 제거
 *   - 줄 앞 탭 들여쓰기 → 2칸 공백
 *   - ☐/□ · ☑/✓/✔ 체크박스 → `- [ ]` / `- [x]`
 *   - • ◦ ▪ ‣ ∙ 유니코드 불릿 → `-`
 *   - 3줄 이상 연속 빈 줄 → 2줄(\n\n), 앞뒤 공백 제거(trim)
 *
 * #281 초안의 `\u00A0 → ' '` 치환은 넣지 않는다: CB4-a ②안·기존 테스트·embed-vectors N04가
 * NBSP 보존을 요구하므로 그대로 두면 회귀가 된다.
 * 코드 펜스(```) 내부는 원문 보존이 우선이므로 줄 단위 변환을 건너뛴다(#270-3 정합).
 */
export function normalizePasteMarkdown(s: string): string {
  const charNormalized = normalizePaste(s);
  const lines = charNormalized.replace(/\r\n?/g, '\n').replace(ZERO_WIDTH, '').split('\n');

  let inFence = false;
  const normalizedLines = lines.map((line) => {
    if (FENCE_LINE.test(line)) {
      inFence = !inFence;
      return line;
    }
    if (inFence) return line; // 펜스 코드 내부 원문 보존

    const leading = line.match(/^[ \t]*/)?.[0] ?? '';
    const expandedIndent = leading.replace(/\t/g, '  ');
    const body = line
      .slice(leading.length)
      .replace(/^[☐□]\s+/, '- [ ] ')
      .replace(/^[☑✓✔]\s+/, '- [x] ')
      .replace(/^[•◦▪‣∙]\s+/, '- ');
    return expandedIndent + body;
  });

  return normalizedLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
