// 축5(1286 §5 공통 게이트 · 1293-클로드B F-1~F-8): <details>/<summary> 틀을 버리고
// 같은 동작(.open 속성 · 'toggle' 이벤트 · summary 클릭·키보드로 펼치고 접기 · 닫히면 본문 숨김)만
// 그대로 남긴다. 인스펙터(클로드 총괄 셸)에 그대로 꽂을 수 있게 일반 div로 만든다.
// 1310-클로드B 차단 2 수선: app.ts가 summary를 누르지 않고 코드로 바로 여는 길(모바일 [구역] 탭,
// (zonePanel.el as HTMLDetailsElement).open = true)도 클릭과 똑같이 open 속성·aria-expanded를
// 맞추고 'toggle'을 쏴야 한다 — 그래서 open은 평범한 필드가 아니라 getter/setter다.
// zone-panel-0124 시험은 el.open을 바로 대입한 뒤 el.fire('toggle')로 리스너를 수동 호출하는데,
// 그 mock엔 dispatchEvent가 없어 대입 자체는 아무것도 쏘지 못한다 — 그래도 리스너가 get으로
// 최신 상태를 읽기만 하면 되므로 그대로 통과한다(실제 DOM에선 dispatchEvent가 있어 대입만으로도 쏜다).
export interface Disclosure {
  el: HTMLElement;
  summary: HTMLElement;
}

export function createDisclosure(doc: Document): Disclosure {
  const el = doc.createElement('div') as HTMLElement;
  const summary = doc.createElement('summary');
  summary.setAttribute('role', 'button');
  summary.setAttribute('tabindex', '0');
  summary.setAttribute('aria-expanded', 'false');
  // CSS([data-disclosure]:not([open]) > :not(summary), 1310 수선)가 닫힘 본문을 숨기는 훅.
  // class는 각 패널이 바로 뒤에서 el.className = '...'으로 덮어쓰므로 class 대신 속성을 쓴다.
  el.setAttribute('data-disclosure', '');

  let isOpen = false;
  Object.defineProperty(el, 'open', {
    configurable: true,
    get: () => isOpen,
    set(next: boolean) {
      const value = !!next;
      if (value === isOpen) return;
      isOpen = value;
      if (value) el.setAttribute?.('open', '');
      else el.removeAttribute?.('open');
      summary.setAttribute?.('aria-expanded', value ? 'true' : 'false');
      el.dispatchEvent?.(new Event('toggle'));
    },
  });

  const toggle = (): void => {
    (el as unknown as { open: boolean }).open = !isOpen;
  };
  summary.addEventListener('click', toggle);
  summary.addEventListener('keydown', (ev: unknown) => {
    const key = (ev as KeyboardEvent | undefined)?.key;
    if (key === 'Enter' || key === ' ') {
      (ev as KeyboardEvent).preventDefault?.();
      toggle();
    }
  });

  return { el, summary };
}
