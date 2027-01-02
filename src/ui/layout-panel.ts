// 0111 (878 무료 컨트롤 · 842 §3): 여백·글자 크기 패널. 무료 100% · 게이트 없음 · 네트워크 0 · 저장소 0.
// - 기존 LayoutPrefs(298 #4 P5, 12/15/20mm · 9.5/10/10.5pt)만 쓴다. .rpage 스키마 변경 0(layout 필드는 이미 있음).
// - '기본'은 프리셋 기준선 그대로(layout 없음). 한쪽만 고르면 다른 쪽은 가운데 값(15mm · 10pt)으로 맞춘다.
import { VALID_FONT_PT, VALID_MARGIN_MM, type FontPt, type LayoutPrefs, type MarginMm } from '../lib/rpage-io';
import { createDisclosure } from './disclosure';

export const LAYOUT_DEFAULT_MARGIN: MarginMm = 15;
export const LAYOUT_DEFAULT_FONT: FontPt = 10;
const BASE = 'base';

export const LAYOUT_MESSAGES = {
  APPLIED: '여백과 글자 크기를 바꿨어요.',
  RESET: '프리셋 기본 여백과 글자 크기로 돌렸어요.',
} as const;

export interface LayoutPanelDeps {
  getLayout(): LayoutPrefs | undefined;
  setLayout(next: LayoutPrefs | undefined): void;
  onStatus(msg: string): void;
}

export interface LayoutPanel {
  el: HTMLElement;
  refresh(): void;
}

/** 선택값 두 개를 LayoutPrefs로. 둘 다 기본이면 undefined, 한쪽만 기본이면 가운데 값. */
export function layoutFromChoice(margin: string, font: string): LayoutPrefs | undefined {
  const m = VALID_MARGIN_MM.find((v) => String(v) === margin);
  const f = VALID_FONT_PT.find((v) => String(v) === font);
  if (m === undefined && f === undefined) return undefined;
  return { marginMm: m ?? LAYOUT_DEFAULT_MARGIN, fontPt: f ?? LAYOUT_DEFAULT_FONT };
}

/** 0129: 같은 조판이면 true(없음은 없음끼리만 같다). 바뀐 것 없는 change에 재조판·안내를 생략하려고 쓴다. */
export function sameLayout(a: LayoutPrefs | undefined, b: LayoutPrefs | undefined): boolean {
  if (!a || !b) return a === b;
  return a.marginMm === b.marginMm && a.fontPt === b.fontPt;
}

function makeSelect(label: string, values: readonly number[], unit: string, id: string): HTMLSelectElement {
  const sel = document.createElement('select');
  sel.setAttribute('aria-label', label);
  sel.id = id;
  const base = document.createElement('option');
  base.value = BASE;
  base.textContent = '기본';
  sel.append(base);
  for (const v of values) {
    const o = document.createElement('option');
    o.value = String(v);
    o.textContent = `${v}${unit}`;
    sel.append(o);
  }
  return sel;
}

export function createLayoutPanel(deps: LayoutPanelDeps): LayoutPanel {
  const { el, summary } = createDisclosure(document);
  el.className = 'rp-layout';
  summary.textContent = '여백 · 글자';
  const marginSel = makeSelect('여백', VALID_MARGIN_MM, 'mm', 'rp-layout-margin');
  const fontSel = makeSelect('글자 크기', VALID_FONT_PT, 'pt', 'rp-layout-font');
  const marginLabel = document.createElement('label');
  marginLabel.setAttribute('for', 'rp-layout-margin');
  marginLabel.textContent = '여백';
  const fontLabel = document.createElement('label');
  fontLabel.setAttribute('for', 'rp-layout-font');
  fontLabel.textContent = '글자';
  const row = document.createElement('div');
  row.className = 'rp-layout-row';
  row.append(marginLabel, marginSel, fontLabel, fontSel);
  el.append(summary, row);

  const refresh = (): void => {
    const lp = deps.getLayout();
    marginSel.value = lp ? String(lp.marginMm) : BASE;
    fontSel.value = lp ? String(lp.fontPt) : BASE;
  };
  const onChange = (): void => {
    const next = layoutFromChoice(marginSel.value, fontSel.value);
    // 0129: 한쪽만 '기본'으로 돌려 가운데 값이 그대로인 경우 등 실제 값이 같으면 선택만 되돌리고 끝낸다(재조판·안내 0).
    if (sameLayout(next, deps.getLayout())) {
      refresh();
      return;
    }
    deps.setLayout(next);
    refresh();
    deps.onStatus(next ? LAYOUT_MESSAGES.APPLIED : LAYOUT_MESSAGES.RESET);
  };
  marginSel.addEventListener('change', onChange);
  fontSel.addEventListener('change', onChange);
  // 0136: 접었다 펼 때 지금 값으로 다시 맞춘다(hf 패널 0112와 같은 규칙). 표시만, 조판·안내 0.
  el.addEventListener('toggle', () => {
    if ((el as HTMLDetailsElement).open) refresh();
  });
  refresh();
  return { el, refresh };
}
