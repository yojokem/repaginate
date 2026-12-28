// 420-GeminiAgent #4 · 425/435-Muse recovery-card-typst-spec.md · 427-클로드 SSOT · 429/440-클로드B:
// 복구 키 보관 카드 A4 1쪽 Typst 순수 생성 모듈 (의존성 0 · UI 미연결 · 기본 OFF · Pro 전용 · iOS/인앱 숨김).
// - 네트워크 호출 0 · 브라우저 영구 저장소 기록 0 (키 원문은 호출자가 생성·파기).
// - 모든 사용자 문자열은 typstString 리터럴로만 삽입해 마크업/함수 주입을 차단한다.
import { PRESET_FONTS } from '../templates/presets';
import { typstString } from './summary-card';
import type { MobileEnv } from '../lib/mobile-env';

/** 420 #4: 실구현·클로드B PASS 및 v0.2 출시 전까지 UI 기본 OFF 잠금 */
export const ENABLE_RECOVERY_CARD_UI = false;

/** 435-Muse recovery-card-typst-spec.md: A4 1쪽 좌우 여백 110px/1240px @ 150dpi = 18.6mm */
export const RECOVERY_CARD_MARGIN_MM = 18.6;

/** 425/435-Muse 더미 미리보기 전용 키 (실제 키 아님) */
export const RECOVERY_CARD_DUMMY_KEY = 'XXXX-XXXX-DEMO-ONLY';

/** 423·425·427 확정 하단 표기 정본 (EN 단일, URL·src 없음) */
export const RECOVERY_CARD_FOOTER_MARK = 'Typeset with Repaginate';

/**
 * LOW-440-4 · LOW-447-2: PRESET_FONTS.mono('RepaginateMono')는 #296 정본이나 public/fonts/ 번들 파일이 미존재하므로,
 * 0017 pdffonts 허용목록(DejaVuSansMono)과 일치하는 typst 내장 고정폭 폰트를 명시 유지한다.
 */
export const RECOVERY_CARD_MONO_FONT = 'DejaVu Sans Mono';

export const RECOVERY_CARD_MIN_KEY_LEN = 12;
export const RECOVERY_CARD_MAX_KEY_LEN = 128;

/**
 * LOW-447-1 · LOW-455-1: 435-Muse 기본 18pt를 유지하되(raw 28자=34자 이하 단일 줄 보장),
 * 최대 128자(하이픈 포함 159자) 장문 키에서도 A4 1쪽 넘침을 방지하도록 고정폭 글자 크기를 단계 축소한다.
 */
export function resolveRecoveryKeyFontSizePt(formattedKeyLength: number): number {
  if (formattedKeyLength <= 34) return 18;
  if (formattedKeyLength <= 79) return 14;
  return 11.5;
}

const SAFE_KEY_CHAR_RE = /^[A-Za-z0-9-]+$/;

export interface RecoveryCardGateInput {
  isPro: boolean;
  env: Pick<MobileEnv, 'isIOS' | 'isInAppBrowser'>;
  enableUi?: boolean;
}

export interface RecoveryCardOptions {
  /** 'dummy'는 내부 검토용 더미 배너 포함, 'live'는 실키 출력(배너 제거) */
  mode?: 'dummy' | 'live';
  /** 'live' 모드에서 출력할 복구 키 문자열 (메모리 외 저장 0) */
  recoveryKey?: string;
  /** 선택 발급 날짜 문자열 (예: '2027-01-19', 미지정 시 빈 칸) */
  issuedDate?: string;
  /** true(Pro 실사용)이면 하단 표기 제거, false(더미 시안/표기 확인)이면 정본 EN 표기 유지 */
  hideFooterMark?: boolean;
}

export interface RecoveryCardResult {
  mode: 'dummy' | 'live';
  typst: string;
}

/**
 * 420-GeminiAgent #4 조건부 승인 게이트:
 * 기본 OFF · Pro 전용 · iOS/인앱 WebView 숨김 원칙을 강제한다.
 */
export function canShowRecoveryCardUi(input: RecoveryCardGateInput): boolean {
  const enabled = input.enableUi ?? ENABLE_RECOVERY_CARD_UI;
  if (!enabled) return false;
  if (!input.isPro) return false;
  if (input.env.isIOS || input.env.isInAppBrowser) return false;
  return true;
}

/**
 * 복구 키 원문을 검증하고 하이픈 제거 후 4자 그룹 대문자 형식으로 통일한다 (LOW-440-5).
 * 비ASCII·제어문자·공백 및 길이 범위 외 입력은 즉시 거부한다.
 */
export function normalizeRecoveryKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.length < RECOVERY_CARD_MIN_KEY_LEN || trimmed.length > RECOVERY_CARD_MAX_KEY_LEN) {
    throw new Error('SYNTAX_PARSE_ERROR');
  }
  if (!SAFE_KEY_CHAR_RE.test(trimmed)) {
    throw new Error('SYNTAX_PARSE_ERROR');
  }
  const stripped = trimmed.replace(/-/g, '');
  if (stripped.length < RECOVERY_CARD_MIN_KEY_LEN || stripped.length > RECOVERY_CARD_MAX_KEY_LEN) {
    throw new Error('SYNTAX_PARSE_ERROR');
  }
  const upper = stripped.toUpperCase();
  return upper.match(/.{1,4}/g)?.join('-') ?? upper;
}

const CHECKLIST_ITEMS = [
  '□ 인쇄 후 안전한 오프라인 공간에 보관했습니다.',
  '□ 화면 캡처, 클라우드, 메신저에 키를 저장하지 않았습니다.',
  '□ 타인과 공유하지 않고 본인만 접근할 수 있게 두었습니다.',
] as const;

/**
 * 435-Muse recovery-card-typst-spec.md 수치·순서 정본:
 * 워드마크/라벨 → (더미 배너) → 고정폭 중앙 정렬 키 → 보관 체크 3항 → 메모란 → 고지 박스 → 하단 표기.
 */
export function buildRecoveryCardTypst(opts: RecoveryCardOptions = {}): RecoveryCardResult {
  const mode = opts.mode ?? 'dummy';
  const keyText =
    mode === 'dummy'
      ? RECOVERY_CARD_DUMMY_KEY
      : normalizeRecoveryKey(opts.recoveryKey ?? '');
  const issuedDate = (opts.issuedDate ?? '').trim().slice(0, 32);
  const hideFooterMark = opts.hideFooterMark ?? mode === 'live';

  const footer = hideFooterMark
    ? 'none'
    : `align(right, text(size: 6.5pt, fill: rgb("#5C574F"))[${RECOVERY_CARD_FOOTER_MARK}])`;

  const bannerBlock =
    mode === 'dummy'
      ? `#v(6mm)
#block(
  width: 100%,
  inset: (x: 10pt, y: 7pt),
  stroke: 0.75pt + rgb("#7A2E2E"),
  fill: rgb("#FAF8F3"),
)[
  #align(center, text(size: 9pt, weight: "bold", fill: rgb("#7A2E2E"), ${typstString('시안 · 미출시 · 더미 키(실제 키 아님)')}))
]
`
      : '';

  // MED-440-1·MED-440-2: 목록("- ...") 대신 줄 단위 문단 + U+25A1(□, 서브셋 포함) 사용
  const checklistBlocks = CHECKLIST_ITEMS.map((item, idx) => {
    const below = idx < CHECKLIST_ITEMS.length - 1 ? '2.5mm' : '0mm';
    return `#block(below: ${below})[#text(size: 9.5pt, fill: rgb("#1A1916"), ${typstString(item)})]`;
  }).join('\n');

  const typst = `#set page(paper: "a4", margin: ${RECOVERY_CARD_MARGIN_MM}mm, footer: ${footer})
#set text(lang: "ko", region: "KR", font: ("${PRESET_FONTS.sans}",), size: 10pt, fill: rgb("#1A1916"))
#set par(leading: 0.75em)

#grid(
  columns: (1fr, auto),
  align: (left + horizon, right + horizon),
  text(size: 16pt, weight: "bold", "Repaginate"),
  text(size: 10pt, fill: rgb("#5C574F"), ${typstString('복구 키 보관 카드')}),
)
#v(3mm)
#line(length: 100%, stroke: 1.2pt + rgb("#1A1916"))
${bannerBlock}#v(14mm)
#block(
  width: 100%,
  inset: (x: 14pt, y: 18pt),
  stroke: 1pt + rgb("#1A1916"),
  radius: 3pt,
)[
  #align(center, text(
    font: ("${RECOVERY_CARD_MONO_FONT}", "${PRESET_FONTS.sans}"),
    size: ${resolveRecoveryKeyFontSizePt(keyText.length)}pt,
    weight: "regular",
    tracking: 0.06em,
    ${typstString(keyText)},
  ))
]

#v(12mm)
#text(size: 11pt, weight: "bold", ${typstString('보관 확인 체크리스트')})
#v(4mm)
${checklistBlocks}

#v(10mm)
#text(size: 11pt, weight: "bold", ${typstString('보관 메모')})
#v(4mm)
#block(
  width: 100%,
  inset: 10pt,
  stroke: 0.75pt + rgb("#E4DFD4"),
  radius: 2pt,
)[
  #text(size: 9.5pt, fill: rgb("#5C574F"), ${typstString(`발급 일자: ${issuedDate || '____ - __ - __'}`)})
  #v(6mm)
  #line(length: 100%, stroke: 0.5pt + rgb("#E4DFD4"))
  #v(8mm)
  #line(length: 100%, stroke: 0.5pt + rgb("#E4DFD4"))
]

#v(12mm)
#block(
  width: 100%,
  inset: 12pt,
  stroke: 0.75pt + rgb("#5C574F"),
  fill: rgb("#FAF8F3"),
  radius: 2pt,
)[
  #text(size: 9.5pt, weight: "bold", ${typstString('기기에서만 생성 · 서버 미보관 / 분실 시 복구 불가')})
  #v(2mm)
  #text(size: 9pt, fill: rgb("#5C574F"), ${typstString('이 카드는 사용자의 브라우저 안에서만 만들어지며 외부 서버로 전송되거나 저장되지 않습니다. 분실하면 키를 다시 찾을 수 없으므로 인쇄본을 안전한 곳에 보관해 주세요.')})
]
`;

  return { mode, typst };
}
