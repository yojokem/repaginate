// 축5(1286 §5 공통 게이트 · 1293-클로드B F-1~F-8): <details>/<summary> 틀을 버리고
// 같은 동작(.open 속성 · 'toggle' 이벤트 · summary 클릭·키보드로 펼치고 접기)만 그대로 남긴다.
// 인스펙터(클로드 총괄 셸)에 그대로 꽂을 수 있게 일반 div로 만든다.
export interface Disclosure {
  el: HTMLElement;
  summary: HTMLElement;
}

export function createDisclosure(doc: Document): Disclosure {
  const el = doc.createElement('div') as HTMLElement & { open?: boolean };
  const summary = doc.createElement('summary');
  summary.setAttribute('role', 'button');
  summary.setAttribute('tabindex', '0');
  summary.setAttribute('aria-expanded', 'false');
  el.open = false; // <details> 기본값(닫힘)과 같다. 네이티브 open 속성은 없으니 평범한 속성 하나로만 흉내 낸다.

  // 네이티브 <details>는 summary를 누르면 스스로 open을 뒤집고 'toggle'을 쏜다. div는 그 동작이
  // 없어 직접 흉내 낸다 — el.open과 addEventListener('toggle', ...)는 그대로 건드리지 않는다
  // (기존 호출부·시험이 el.open을 평범한 값으로, 'toggle'을 보통 리스너로 쓰기 때문).
  const toggle = (): void => {
    el.open = !el.open;
    if (el.open) el.setAttribute?.('open', '');
    else el.removeAttribute?.('open');
    summary.setAttribute?.('aria-expanded', el.open ? 'true' : 'false');
    el.dispatchEvent?.(new Event('toggle'));
  };
  summary.addEventListener('click', toggle);
  summary.addEventListener('keydown', (ev: unknown) => {
    const key = (ev as KeyboardEvent | undefined)?.key;
    if (key === 'Enter' || key === ' ') {
      (ev as KeyboardEvent).preventDefault?.();
      toggle();
    }
  });

  return { el: el as HTMLElement, summary };
}
