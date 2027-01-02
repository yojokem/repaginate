// 1286 §3: 640px 이하 머리줄은 로고 · PDF 저장 · ⋯ 만 두고, 나머지 조작은 ⋯ 를 눌러 펼친다. 컨트롤은 옮기지 않고 CSS로만 감춘다.
export function createMobileMore(doc: Document, header: HTMLElement): HTMLButtonElement {
  const btn = doc.createElement('button');
  btn.type = 'button';
  btn.className = 'rp-more';
  btn.textContent = '⋯';
  btn.setAttribute('aria-label', '더보기');
  const set = (open: boolean) => {
    header.setAttribute('data-more', open ? 'open' : 'closed');
    btn.setAttribute('aria-expanded', String(open));
  };
  let open = false;
  btn.addEventListener('click', () => set((open = !open)));
  header.addEventListener('keydown', (ev) => {
    if ((ev as KeyboardEvent).key !== 'Escape' || !open) return;
    set((open = false));
    btn.focus();
  });
  // 펼친 목록에서 동작 버튼을 누르면 접는다. 선택칸과 펼침 패널 안은 그대로 둔다.
  header.addEventListener('click', (ev) => {
    const hit = (ev.target as Element | null)?.closest?.('button');
    if (open && hit && hit !== btn && !hit.closest('details, [data-disclosure]')) set((open = false));
  });
  set(false);
  return btn;
}
