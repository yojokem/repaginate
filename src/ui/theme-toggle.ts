// 0043 (554-Muse 조건 2): 헤더 우측 단일 버튼 순환. 아이콘은 모드별(시스템/해/달), 라벨에 현재·다음 모드.
import { themeToggleLabel, type ThemeController, type ThemeMode } from '../lib/theme';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** 아이콘은 currentColor(= --ink) 선 하나. 경계 대비는 --ink/--paper 쌍(테스트에서 수치 기록). */
const ICON_PATHS: Record<ThemeMode, string[]> = {
  // 시스템: 반쪽 채운 원
  system: ['M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z', 'M12 3v18a9 9 0 0 0 0-18z'],
  // 라이트: 해
  light: [
    'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8z',
    'M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  ],
  // 다크: 달
  dark: ['M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z'],
};

function icon(mode: ThemeMode): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  ICON_PATHS[mode].forEach((d, i) => {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    if (mode === 'system' && i === 1) p.setAttribute('fill', 'currentColor');
    svg.appendChild(p);
  });
  return svg;
}

export interface ThemeToggle {
  el: HTMLButtonElement;
  dispose(): void;
}

export function createThemeToggle(controller: ThemeController): ThemeToggle {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'rp-theme-toggle';
  btn.dataset.testid = 'theme-toggle';
  const render = (mode: ThemeMode) => {
    // 0132: 시스템 모드에서 OS 다크 설정만 바뀌면 같은 모드로 다시 통지된다. 모드가 같으면 아이콘·라벨을 다시 만들지 않는다.
    if (btn.dataset.themeMode === mode) return;
    const label = themeToggleLabel(mode);
    btn.setAttribute('aria-label', label);
    btn.title = label;
    btn.dataset.themeMode = mode;
    btn.replaceChildren(icon(mode));
  };
  const unsubscribe = controller.subscribe((mode) => render(mode));
  const onClick = () => { controller.cycle(); };
  btn.addEventListener('click', onClick);
  return {
    el: btn,
    dispose() {
      unsubscribe();
      btn.removeEventListener('click', onClick);
    },
  };
}
