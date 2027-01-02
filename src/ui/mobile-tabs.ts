// 축6 (ARCHITECTURE-v2 §7): 640px 이하 하단 탭 3개. 보이는 화면만 바꾸고 문서 상태는 건드리지 않는다.
export const MOBILE_TABS = [
  ['edit', '편집'],
  ['preview', '미리보기'],
  ['zones', '구역'],
] as const;
export type MobileTab = (typeof MOBILE_TABS)[number][0];

export function createMobileTabs(doc: Document, shell: HTMLElement, onSelect?: (tab: MobileTab) => void): HTMLElement {
  const nav = doc.createElement('nav');
  nav.className = 'rp-tabs';
  nav.setAttribute('aria-label', '화면 전환');
  const buttons: HTMLButtonElement[] = [];
  const select = (tab: MobileTab) => {
    shell.setAttribute('data-rp-tab', tab);
    MOBILE_TABS.forEach(([id], i) => buttons[i].setAttribute('aria-pressed', String(id === tab)));
    onSelect?.(tab);
  };
  for (const [id, label] of MOBILE_TABS) {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.setAttribute('data-tab', id);
    btn.addEventListener('click', () => select(id));
    buttons.push(btn);
    nav.appendChild(btn);
  }
  select('edit');
  return nav;
}
