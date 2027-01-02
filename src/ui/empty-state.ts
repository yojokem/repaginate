// 0176 (1194-피클 W3 · 1169 UI/UX 총괄): 빈 상태·첫 사용 안내·파일 열기 오류 문구.
// 무료 · 게이트 신설 0 · 편집 잠금 0 · 네트워크 0 · textContent만 사용(innerHTML 0).
// SSOT(143·427·1174): 미출시 기능·"AI 연결"·"E2EE"·앱스토어 표현 0. 지원 형식 나열 0(형식 목록은 열기 accept가 정본).

export const EMPTY_STATE_COPY = {
  title: '여기에 A4 미리보기가 나타나요',
  steps: [
    '왼쪽에 노션이나 텍스트를 붙여넣거나 [열기]로 파일을 불러오세요.',
    '오른쪽에서 A4로 나뉜 쪽을 바로 확인하세요.',
    '[PDF 저장]으로 내려받으세요. 글은 이 브라우저 안에서만 처리돼요.',
  ],
} as const;

/** 0176: 파일 열기 실패 공통 문구(원인 + 다음 행동). 기존 '파일을 불러올 수 없습니다.' 대체 */
export const FILE_OPEN_FAILED = '이 파일을 열지 못했어요. 파일이 손상되지 않았는지 확인한 뒤 다시 열어 주세요.';

export interface EmptyStateDoc {
  createElement(tag: string): HTMLElement;
}

export function createEmptyState(doc: EmptyStateDoc): HTMLElement {
  const box = doc.createElement('div');
  box.className = 'rp-empty-state';
  box.setAttribute('aria-hidden', 'true'); // 같은 안내는 textarea placeholder·aria-label이 이미 읽힌다(중복 낭독 0)
  const title = doc.createElement('p');
  title.className = 'rp-empty-title';
  title.textContent = EMPTY_STATE_COPY.title;
  const list = doc.createElement('ol');
  list.className = 'rp-empty-steps';
  for (const step of EMPTY_STATE_COPY.steps) {
    const li = doc.createElement('li');
    li.textContent = step;
    list.appendChild(li);
  }
  box.appendChild(title);
  box.appendChild(list);
  return box;
}

/** 본문이 공백뿐이면 보이고, 한 글자라도 있으면 숨긴다. */
export function syncEmptyState(el: { hidden: boolean }, text: string): void {
  el.hidden = text.trim().length > 0;
}
