// 0112 (878 무료 컨트롤 · 842 §3): 머리글 · 바닥글 · 쪽번호 패널. 무료 100% · 게이트 없음 · 네트워크 0 · 저장소 0.
// - 기존 HeaderFooterPrefs(0081, 60자 정화 · off / n / n/total)만 쓴다. .rpage 스키마 변경 0(hf 필드는 이미 있음).
// - 무료 하단 Typeset 표기는 pageChrome이 그대로 붙인다(842 게이트 5는 Pro 몫, 여기서 건드리지 않음).
import { MAX_HF_CHARS, sanitizeHfText, type HeaderFooterPrefs, type PageNumbering } from '../lib/rpage-io';
import { createDisclosure } from './disclosure';

const BASE = 'base';

export const HF_MESSAGES = {
  APPLIED: '머리글·바닥글·쪽번호를 바꿨어요.',
  RESET: '머리글·바닥글·쪽번호를 기본으로 돌렸어요.',
} as const;

/** 쪽번호 선택지. '기본'은 프리셋 기본(1 / N)이라 numbering 없음. */
export const HF_NUMBERING_CHOICES: readonly { value: string; label: string }[] = [
  { value: BASE, label: '기본 (1 / N)' },
  { value: 'n', label: '숫자만' },
  { value: 'off', label: '끄기' },
];

export interface HfPanelDeps {
  getHf(): HeaderFooterPrefs | undefined;
  setHf(next: HeaderFooterPrefs | undefined): void;
  onStatus(msg: string): void;
}

export interface HfPanel {
  el: HTMLElement;
  refresh(): void;
}

/** 입력 세 개를 HeaderFooterPrefs로. 남는 값이 없으면 undefined. */
export function hfFromChoice(header: string, footer: string, numbering: string): HeaderFooterPrefs | undefined {
  const out: HeaderFooterPrefs = {};
  const h = sanitizeHfText(header);
  if (h) out.header = h;
  const f = sanitizeHfText(footer);
  if (f) out.footerText = f;
  if (numbering === 'n' || numbering === 'off') out.numbering = numbering as PageNumbering;
  return Object.keys(out).length > 0 ? out : undefined;
}

/** 0127: 두 설정이 조판 결과로 같은지(빈 값과 기본 쪽번호는 없음과 같다). */
export function sameHf(a: HeaderFooterPrefs | undefined, b: HeaderFooterPrefs | undefined): boolean {
  return (a?.header ?? '') === (b?.header ?? '')
    && (a?.footerText ?? '') === (b?.footerText ?? '')
    && (a?.numbering ?? BASE) === (b?.numbering ?? BASE);
}

function makeInput(label: string): HTMLInputElement {
  const input = document.createElement('input');
  input.type = 'text';
  input.maxLength = MAX_HF_CHARS;
  input.setAttribute('aria-label', label);
  input.autocomplete = 'off';
  return input;
}

export function createHfPanel(deps: HfPanelDeps): HfPanel {
  const { el, summary } = createDisclosure(document);
  el.className = 'rp-hf';
  summary.textContent = '머리글 · 바닥글 · 쪽번호';
  const headerInput = makeInput('머리글');
  headerInput.placeholder = '머리글 (60자까지)';
  const footerInput = makeInput('바닥글');
  footerInput.placeholder = '바닥글 (60자까지)';
  const numSel = document.createElement('select');
  numSel.setAttribute('aria-label', '쪽번호');
  for (const c of HF_NUMBERING_CHOICES) {
    const o = document.createElement('option');
    o.value = c.value;
    o.textContent = c.label;
    numSel.append(o);
  }
  const numLabel = document.createElement('span');
  numLabel.textContent = '쪽번호';
  const row = document.createElement('div');
  row.className = 'rp-hf-row';
  // 0167: 세 칸을 한 번에 비우는 '기본으로' 버튼. 이미 기본이면 눌러도 조판·안내 없음.
  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'rp-hf-reset';
  resetBtn.textContent = '기본으로';
  resetBtn.setAttribute('aria-label', '머리글·바닥글·쪽번호를 기본으로');
  // styles.css 무터치(0160~0166 접촉 파일): 40px 터치 타깃은 style 속성으로 준다(CSP style-src 'unsafe-inline' 허용 범위).
  resetBtn.setAttribute('style', 'min-height:40px;box-sizing:border-box;padding:0 10px');
  row.append(headerInput, footerInput, numLabel, numSel, resetBtn);
  el.append(summary, row);

  const refresh = (): void => {
    const hf = deps.getHf();
    headerInput.value = hf?.header ?? '';
    footerInput.value = hf?.footerText ?? '';
    numSel.value = hf?.numbering === 'n' || hf?.numbering === 'off' ? hf.numbering : BASE;
  };
  // 글자 입력은 change(Enter·포커스 이탈)에서만 반영한다: 한 글자마다 조판하지 않는다.
  const onChange = (): void => {
    const next = hfFromChoice(headerInput.value, footerInput.value, numSel.value);
    // 0127: 정화 뒤 값이 지금과 같으면(앞뒤 공백만 더함 등) 다시 조판하지 않고 안내도 띄우지 않는다.
    if (sameHf(next, deps.getHf())) {
      refresh();
      return;
    }
    deps.setHf(next);
    refresh();
    deps.onStatus(next ? HF_MESSAGES.APPLIED : HF_MESSAGES.RESET);
  };
  headerInput.addEventListener('change', onChange);
  footerInput.addEventListener('change', onChange);
  numSel.addEventListener('change', onChange);
  resetBtn.addEventListener('click', () => {
    if (deps.getHf() === undefined) {
      refresh();
      return;
    }
    deps.setHf(undefined);
    refresh();
    deps.onStatus(HF_MESSAGES.RESET);
  });
  el.addEventListener('toggle', () => {
    if ((el as HTMLDetailsElement).open) refresh();
  });
  refresh();
  return { el, refresh };
}
