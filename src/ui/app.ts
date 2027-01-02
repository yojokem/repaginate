import { ERROR_CATALOG, type ErrorCode } from '../lib/errors';
import { lineMoveEdit, lineMoveFromKey } from './line-move';
import { FORMAT_META, FORMAT_ORDER, SHORTCUT_ROWS, formatEdit, formatFromKey, type FormatEdit, type FormatKind } from './format';
import { MAX_INPUT_BYTES } from '../core/transpile';
import { normalizePaste } from '../normalizePaste';
import {
  importLocalFile,
  saveFailMessage,
  type HeaderFooterPrefs,
  type LayoutPrefs,
  type PresetId,
  type RpageMeta,
} from '../lib/rpage-io';
import { loadDraft, saveDraft, wipeAllLocalData } from '../lib/draft-store';
import { isProPresetId, PRO_PRESET_BASELINE, PRO_PRESET_IDS, resolvePreset } from '../templates/presets';
import { createHfPanel } from './hf-panel';
import { CompileController, type CompilerStatus } from '../lib/compile-controller';
import { SaveQueue } from '../lib/save-queue';
import { TypstWorkerClient, type CompileResult } from '../worker/client';
import { SAMPLE_DOCS } from '../data/samples';
import {
  buildInAppGuidance,
  buildPdfFilename,
  copyShareableUrl,
  detectMobileEnv,
  exportPdfWithFallback,
  resolveInAppUiPolicy,
} from '../lib/mobile-env';
import { extractClipboardMarkdown, insertTextAtSelection } from '../lib/paste-html';
import { createMobileTabs } from './mobile-tabs';
import { createMobileMore } from './mobile-more';
import { createProModal, POLAR_PRO_CHECKOUT_URL, resolveFeatureGate } from './pro-modal';
import { createAppBetaBadge, createBetaProGateNote } from './beta-notice';
import { createBrandKitPanel } from './brand-kit-panel';
import { createMergePanel, downloadMergedBook } from './merge-panel';
import { createLayoutPanel } from './layout-panel';
import { createPreflightPanel } from './preflight';
import { createKitStore } from '../lib/brand-kit';
import { readCachedLicense, validatePolarLicenseKey } from '../lib/polar-license';
import { resolvePrefillTarget, stripCheckoutIdFromUrl } from '../lib/prefill';
import { trackEvent, toByteBucket } from '../lib/analytics';
import { parseHandoffFragment, stripHandoffFromUrl, type HandoffResult } from '../lib/handoff';
import { buildOutlinePanel, cleanPastedText, outlineJumpRange, renderRescueBadge } from './wire-ready';
import { BRAND_SOURCE_ATTR, brandSourceMedia, getThemeController } from '../lib/theme';
import { createThemeToggle } from './theme-toggle';
import { applyEditTo, isShownWithin } from './dom-edit';
import { createHistoryController, createHistoryPanel } from './history-panel';
import { createZoneController, createZonePanel, ZONE_MESSAGES } from './zone-panel';
import { createZoneBar } from './zone-bar';
import { exportRpageV2 } from '../lib/rpage-v2';
import { missingGlyphNotice } from '../lib/font-coverage';
import { parseColumns, parseZones, type DocZones, type ZoneColumns } from '../lib/zones';
import { buildDocumentTypst } from '../core/zone-typst';
import { diffTextEdit, diffTextEditAt } from './text-edit-diff';
import { createFindPanel, createFindReplaceController } from './find-replace'; // 0142
import type { ProbeWorker } from './regex-guard'; // 0144
import { createReviewController, createReviewPanel } from './review-panel';
import { createExportSelect } from './export-select';
import { pdfToMarkdown } from '../lib/doc-import/pdf-text';
import { idbHistoryStorage } from '../lib/version-history-idb';
import { importOfficeFile, isOfficeImportName, isRejectedOfficeName, OFFICE_IMPORT_MESSAGES } from './office-import'; // 0139
import { createEmptyState, syncEmptyState, FILE_OPEN_FAILED } from './empty-state'; // 0176 W3
import { parseLocalOfficeDocumentInWorker } from '../lib/doc-import';
import { createHwp5Adapter } from '../lib/doc-import/hwp5-adapter'; // 0140
import { createImportReportController, createImportReportPanel } from './import-report'; // 0141
import type { DocImportResult } from '../lib/doc-import/types';

const ENCODER = new TextEncoder();
// Alt+1/2/3 단축키·기본 버튼은 무료 3종 고정. Pro 3종 버튼은 gate.isPro(ENABLE_PRO_UI 포함)일 때만 보인다(0079).
const PRESET_ORDER: readonly PresetId[] = ['2col', 'outline', 'report'];
const PRESET_LABELS: Record<PresetId, string> = {
  '2col': '2단 요약',
  outline: '개조식',
  report: 'A4 리포트',
  // 806-Muse §1 정본 노출명(KR). 내부 id는 화면에 쓰지 않는다.
  academic: '논문',
  book: '전자책',
  handout: '핸드아웃',
};

/** 0079: 무료 상태에서 Pro 판형 파일·초안을 열었을 때 상태 줄 1줄 안내(806-Muse §1 형태, Muse 대조 대기). */
export function proFallbackNotice(id: PresetId, isPro: boolean): string | null {
  if (isPro || !isProPresetId(id)) return null;
  const fb = PRO_PRESET_BASELINE[id].fallback;
  return `${PRESET_LABELS[id]} 판형은 Pro에서 사용할 수 있어요. ${PRESET_LABELS[fb]} 판형으로 열었습니다.`;
}

// 112-클로드B R1: macOS Option+1/2/3은 e.key가 ¡™£ 등 특수문자로 들어오므로 물리 키 e.code로 판별한다.
const DIGIT_CODES = ['Digit1', 'Digit2', 'Digit3'] as const;
export function presetFromAltDigitCode(code: string): PresetId | null {
  const idx = (DIGIT_CODES as readonly string[]).indexOf(code);
  return idx === -1 ? null : PRESET_ORDER[idx];
}

// 115-클로드B P1: Windows AltGr(ctrlKey+altKey)과 Alt+Meta 조합은 프리셋 전환에서 제외한다.
export function presetFromAltKey(e: { altKey: boolean; ctrlKey: boolean; metaKey: boolean; code: string }): PresetId | null {
  return e.altKey && !e.ctrlKey && !e.metaKey ? presetFromAltDigitCode(e.code) : null;
}

/** 100-클로드B §2-4: UTF-8 멀티바이트(한글) 문자 경계를 깨지 않고 64 KiB 이내로 절단 */
export function truncateToUtf8Bytes(input: string, maxBytes = MAX_INPUT_BYTES): string {
  if (ENCODER.encode(input).byteLength <= maxBytes) return input;
  let bytes = 0;
  let out = '';
  for (const ch of input) {
    const len = ENCODER.encode(ch).byteLength;
    if (bytes + len > maxBytes) break;
    bytes += len;
    out += ch;
  }
  return out;
}

function asErrorCode(err: unknown): ErrorCode {
  if (err instanceof Error && err.message in ERROR_CATALOG) {
    return err.message as ErrorCode;
  }
  return 'SYNTAX_PARSE_ERROR';
}

const RPAGE_V2_NOTICE = {
  CHANGED: '저장된 뒤에 내용이 바뀐 파일이에요. 읽기 전용으로 열었어요.',
  EDIT: '편집하기',
  UNREAD: '이 파일의 첨부나 버전 기록은 아직 열 수 없어요. 다시 저장하면 빠지니 원본을 보관해 주세요.',
} as const;

export async function mountRepaginateApp(root: HTMLElement): Promise<() => void> {
  const env = detectMobileEnv();
  const uiPolicy = resolveInAppUiPolicy(env);
  const cachedLicense = readCachedLicense();
  let gate = resolveFeatureGate(cachedLicense?.active === true); // v0.1: ENABLE_PRO_UI=false → 무료 단일 버전
  const prefill = resolvePrefillTarget(typeof location !== 'undefined' ? location.search : '');
  const sourceChannel = prefill.src; // #331 + 180 P-A3: ?src= 유입 채널 5종 화이트리스트
  const workerClient = new TypstWorkerClient();

  // 186 B-2 · 187 §3: Polar Success URL checkout_id가 URL/Referrer/히스토리에 남지 않도록 즉시 제거(preset·sample·src는 보존)
  if (prefill.hasCheckoutId && typeof location !== 'undefined' && typeof history !== 'undefined') {
    const cleanPath = stripCheckoutIdFromUrl(location.href);
    if (cleanPath) {
      history.replaceState(null, '', cleanPath);
    }
  }

  // 322 §2 · MED-379-1 ①: #t= 핸드오프는 읽자마자 history에서 지운다(checkout_id 제거 뒤 location.href 재조회로 순서대로).
  let handoff: HandoffResult = { text: null, truncated: false };
  if (typeof location !== 'undefined') {
    handoff = parseHandoffFragment(location.hash);
    const noHandoffPath = stripHandoffFromUrl(location.href);
    if (noHandoffPath !== null && typeof history !== 'undefined') {
      try {
        history.replaceState(null, '', noHandoffPath);
      } catch {
        // replaceState 실패 시에도 copyShareableUrl이 #t=를 지운다(MED-379-1 ②)
      }
    }
  }

  let preset: PresetId = '2col';
  let latestPdf: Uint8Array | null = null;
  const saveQueue = new SaveQueue(); // 0071 · LOW-744-1
  const SAVE_CANCELLED = '저장을 취소했어요.'; // 0072 · 761-Muse: 대기열 취소 시 "바로 저장할게요" 잔류 방지(Muse 대조 대기)
  let previewUrl: string | null = null;
  let draftTimer: ReturnType<typeof setTimeout> | null = null;
  let wipeGeneration = 0; // 112-클로드B R2: wipe 클릭 시 증가 → 이전 세대 컴파일 콜백·초안 저장 무시
  let scheduledGen = 0;
  let pasteInputTracked = false;
  let userInteracted = false; // IndexedDB 초안 복원이 사용자 조작(단축키·샘플·프리필·입력)을 덮어쓰지 않도록 가드

  root.replaceChildren();
  const shell = document.createElement('div');
  shell.className = 'rp-shell';

  // 1) 모바일 인앱 브라우저 외부 열기 안내 배너 (#272 · #468 · #471 · 231 AC-2)
  let inAppBannerEl: HTMLDivElement | null = null;
  let bannerCopyBtn: HTMLButtonElement | null = null;
  if (uiPolicy.showExternalOpenBanner) {
    const banner = document.createElement('div');
    banner.className = 'rp-iab-banner';
    banner.dataset.testid = 'inapp-external-banner';
    banner.setAttribute('role', 'region');
    banner.setAttribute('aria-label', '외부 브라우저 열기 안내');
    const guidance = document.createElement('span');
    guidance.textContent = buildInAppGuidance(env);
    const actions = document.createElement('span');
    actions.className = 'rp-iab-actions';
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.textContent = '링크 복사';
    copyBtn.addEventListener('click', async () => {
      const ok = await copyShareableUrl();
      copyBtn.textContent = ok ? '복사됨' : '복사 실패';
      setTimeout(() => {
        copyBtn.textContent = '링크 복사';
      }, 2_000);
    });
    const close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('aria-label', '배너 닫기');
    close.textContent = '×';
    close.addEventListener('click', () => {
      banner.hidden = true;
    });
    actions.append(copyBtn, close);
    banner.append(guidance, actions);
    shell.appendChild(banner);
    inAppBannerEl = banner;
    bannerCopyBtn = copyBtn;
  }

  // 2) 상단 48px 단일 툴바 (브랜드·프리셋3·샘플·.rpage·PDF 저장 / 인앱 차단 시 외부 브라우저 유도)
  const header = document.createElement('header');
  header.className = 'rp-toolbar';
  const brand = document.createElement('a');
  brand.href = '/';
  brand.className = 'rp-brand-link';
  brand.setAttribute('aria-label', 'Repaginate');
  const brandPic = document.createElement('picture');
  const brandDarkSrc = document.createElement('source');
  brandDarkSrc.srcset = '/brand/Repaginate-mark-C2-light.svg';
  brandDarkSrc.media = brandSourceMedia(getThemeController().mode()); // 0044 LOW-557-1: 생성 시점부터 저장 모드
  brandDarkSrc.setAttribute(BRAND_SOURCE_ATTR, ''); // 0043: 수동 테마면 media를 all/not all로 교체
  const brandImg = document.createElement('img');
  brandImg.src = '/brand/Repaginate-mark-C2.svg';
  brandImg.alt = '';
  brandImg.width = 22;
  brandImg.height = 22;
  brandImg.setAttribute('aria-hidden', 'true');
  brandPic.append(brandDarkSrc, brandImg);
  const brandLabel = document.createElement('span');
  brandLabel.textContent = 'Repaginate';
  brand.append(brandPic, brandLabel);

  const presetGroup = document.createElement('div');
  presetGroup.setAttribute('role', 'group');
  presetGroup.setAttribute('aria-label', '조판 프리셋');
  const presetBtns = new Map<PresetId, HTMLButtonElement>();
  for (const id of [...PRESET_ORDER, ...PRO_PRESET_IDS]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = PRESET_LABELS[id];
    btn.dataset.preset = id; // #314 Playwright E2E 계약 ([data-preset])
    btn.setAttribute('aria-pressed', String(id === preset));
    if (isProPresetId(id)) btn.hidden = !gate.isPro; // 0079: v0.1(ENABLE_PRO_UI=false)에서는 항상 숨김
    btn.addEventListener('click', () => setPreset(id));
    presetBtns.set(id, btn);
    presetGroup.appendChild(btn);
  }
  presetGroup.append(...createBetaProGateNote()); // 0180: 고급 판형 버튼 옆
  let pendingPresetNotice: string | null = null; // 0079: 다음 조판 완료 시 상태 줄에 1회 표시

  // 0038: 열어 둔 .rpage의 예약 meta(docId·rev). v0.2 UI는 만들거나 보여주지 않는다.
  let fileMeta: RpageMeta | undefined;
  // 0081: 불러온 .rpage의 layout·hf를 조판·저장에 그대로 싣는다(UI 노출 0). hf는 무료·Pro 모두 반영(842 §3), 무료는 하단 표기 유지.
  let fileLayout: LayoutPrefs | undefined;
  let fileHf: HeaderFooterPrefs | undefined;
  let fileCreatedAt: string | undefined; // 0193: 처음 만든 시각(다시 저장해도 유지)
  let fileColumns: ZoneColumns | undefined; // 1251 배선 B: 문서 단 수(1~4). 없으면 프리셋 기본
  const sampleGroup = document.createElement('div');
  for (const s of SAMPLE_DOCS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = s.label;
    btn.addEventListener('click', () => {
      userInteracted = true;
      preset = s.id;
      syncPresetButtons();
      textarea.value = s.markdown;
      resetZones(); // 0105
      fileMeta = undefined; // 0040 LOW-541-2: 샘플로 갈아타면 열어 둔 .rpage의 docId를 다른 내용에 싣지 않는다.
      triggerCompile();
      trackEvent('sample_load', { preset: s.id, via: 'button', sample: s.slug, src: sourceChannel });
    });
    sampleGroup.appendChild(btn);
  }

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.rpage,.md,.txt,.html,.htm,.hwpx,.pptx,.hwp,.docx,.pdf'; // 0139·0140·0154·0172 · 기둥2 PDF
  fileInput.hidden = true;
  const openBtn = document.createElement('button');
  openBtn.type = 'button';
  openBtn.textContent = '열기';
  openBtn.addEventListener('click', () => fileInput.click());
  const saveRpageBtn = document.createElement('button');
  saveRpageBtn.type = 'button';
  saveRpageBtn.textContent = '.rpage 저장';
  saveRpageBtn.addEventListener('click', () => {
    void saveRpageFile().then((ok) => {
      if (ok) trackEvent('rpage_save', { preset, src: sourceChannel });
    });
  });
  /** 0193 (축1): .rpage는 v2(ZIP)로 저장한다. 지금 글과 맞는 PDF가 있으면 함께 담는다. */
  const saveRpageFile = async (): Promise<boolean> => {
    try {
      await exportRpageV2({
        preset,
        markdown: textarea.value,
        layout: fileLayout,
        meta: fileMeta,
        hf: fileHf,
        zones: zoneCtl.doc(),
        columns: fileColumns,
        createdAt: fileCreatedAt,
        pdf: latestPdf && !saveQueue.isStale ? latestPdf : undefined,
      });
      return true;
    } catch (err) {
      // 0031: 2 MB 초과는 내려받기 전에 막고 안내만 띄운다(원문 불변).
      // 0032 LOW-510-1: 저장 실패에는 64 KB 절단 버튼을 붙이지 않는다(원문 보존 맥락).
      showNotice(saveFailMessage(err));
      return false;
    }
  };

  const exportPdfBtn = document.createElement('button');
  exportPdfBtn.type = 'button';
  exportPdfBtn.className = 'rp-primary';
  exportPdfBtn.textContent =
    uiPolicy.pdfToolbarMode === 'inapp_web_share' ? uiPolicy.pdfButtonLabel : 'PDF 저장';
  exportPdfBtn.hidden = uiPolicy.pdfToolbarMode === 'inapp_external_open';

  const inAppExternalBtn = document.createElement('button');
  inAppExternalBtn.type = 'button';
  inAppExternalBtn.className = 'rp-primary';
  inAppExternalBtn.dataset.testid = 'inapp-external-open';
  inAppExternalBtn.textContent = uiPolicy.pdfButtonLabel;
  inAppExternalBtn.hidden = uiPolicy.pdfToolbarMode !== 'inapp_external_open';

  // 0043 554-Muse Q1: 테마 토글은 헤더 맨 오른쪽(전역 설정 · 항상 보임). proBtn은 exportPdfBtn 앞에 끼므로 순서 불변.
  const theme = getThemeController();
  const themeToggle = createThemeToggle(theme);
  header.append(brand, presetGroup, sampleGroup, openBtn, fileInput, saveRpageBtn, exportPdfBtn, inAppExternalBtn, themeToggle.el);
  brand.after(...createAppBetaBadge()); // 0180
  header.appendChild(createMobileMore(document, header)); // 1286 모바일 ⋯
  exportPdfBtn.after(createExportSelect(() => textarea.value, (message) => showNotice(message))); // 기둥2

  // 0087: 브랜드 키트 패널(842 §3 2번). gate.isPro일 때만 보인다. ENABLE_PRO_UI=false(v0.1)에서는 항상 hidden.
  const brandKitPanel = createBrandKitPanel(
    {
      store: createKitStore(),
      getIsPro: () => gate.isPro,
      getHf: () => fileHf,
      setHf: (hf) => {
        fileHf = hf;
        triggerCompile();
      },
      confirmDelete: (name) => window.confirm(`브랜드 키트 "${name}"을(를) 삭제할까요?`),
    },
    (msg) => {
      statusEl.textContent = msg;
    },
  );
  header.insertBefore(brandKitPanel.el, themeToggle.el);
  brandKitPanel.el.querySelector('.rp-brand-kit-body')?.prepend(...createBetaProGateNote()); // 0180
  brandKitPanel.sync();

  // 0138: 여러 원고 합치기(842 §3 4번 배치·병합). gate.isPro일 때만 보인다. ENABLE_PRO_UI=false(v0.1)에서는 항상 hidden.
  // 편집기 본문은 건드리지 않고 현재 판형·여백·머리글/바닥글로 1권 .rpage를 내려받는다.
  const mergePanel = createMergePanel(
    {
      getIsPro: () => gate.isPro,
      getPreset: () => preset,
      getLayout: () => fileLayout,
      getHf: () => fileHf,
      download: (json, fileName) => {
        // 1334: 성공 문구가 먼저 뜨므로, 만들기에 실패하면 사유로 덮는다.
        void downloadMergedBook(json, fileName).catch((err) => showNotice(saveFailMessage(err)));
      },
    },
    (msg) => {
      statusEl.textContent = msg;
    },
  );
  header.insertBefore(mergePanel.el, themeToggle.el);
  mergePanel.el.querySelector('.rp-brand-kit-body')?.prepend(...createBetaProGateNote()); // 0180
  mergePanel.sync();

  // 3) 본문 워크스페이스 (네이티브 <textarea> + A4 미리보기 data-testid="preview-canvas")
  const main = document.createElement('main');
  main.className = 'rp-workspace';
  const textarea = document.createElement('textarea');
  textarea.className = 'rp-editor';
  textarea.setAttribute('aria-label', '노션·마크다운 입력');
  textarea.placeholder = '노션이나 텍스트를 붙여넣으세요…';

  const previewWrap = document.createElement('section');
  previewWrap.className = 'rp-preview';
  const previewFrame = document.createElement('iframe');
  previewFrame.title = 'A4 PDF 미리보기';
  if (!env.isIOS) {
    // #314 G1/R2/R4/N9 E2E 계약: preview-canvas 요소의 src(blob:) 속성을 직접 검증한다.
    previewFrame.dataset.testid = 'preview-canvas';
    previewWrap.appendChild(previewFrame);
  } else {
    previewWrap.dataset.testid = 'preview-canvas'; // #280 계약 유지(iOS는 iframe 대신 안내문)
    const iosNote = document.createElement('p');
    iosNote.textContent = 'iOS Safari에서는 [PDF 저장]을 눌러 전체 페이지를 확인·저장할 수 있어요.';
    previewWrap.appendChild(iosNote);
  }
  const emptyState = createEmptyState(document); // 0176 W3: 빈 상태 첫 사용 안내(미리보기 영역 · 본문 입력 시 숨김)
  previewWrap.appendChild(emptyState);
  // 0037: 편집 보조 툴바(편집 영역 바로 위, 같은 열 폭) + 단축키 도움말. textarea 1개 모델 유지.
  const editorCol = document.createElement('div');
  editorCol.className = 'rp-editor-col';
  const formatBar = document.createElement('div');
  formatBar.className = 'rp-format-bar';
  formatBar.setAttribute('role', 'toolbar');
  formatBar.setAttribute('aria-label', '서식');
  // 0047 LOW-549-2: 동작은 dom-edit.ts(행동 테스트 대상)로 이동, 내용 불변.
  const applyEdit = (ed: FormatEdit) => applyEditTo(textarea, document, ed);
  const runFormat = (kind: FormatKind) => {
    if (textarea.disabled) return;
    applyEdit(formatEdit(kind, textarea.value, textarea.selectionStart ?? 0, textarea.selectionEnd ?? 0));
  };
  for (const kind of FORMAT_ORDER) {
    const meta = FORMAT_META[kind];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = meta.label;
    btn.dataset.format = kind;
    btn.setAttribute('aria-label', meta.aria);
    btn.title = meta.key ? `${meta.aria} (Ctrl/⌘+${meta.key})` : meta.aria;
    // 버튼을 눌러도 textarea 선택이 풀리지 않게 포커스 이동을 막는다.
    btn.addEventListener('mousedown', (ev) => ev.preventDefault());
    btn.addEventListener('click', () => runFormat(kind));
    formatBar.appendChild(btn);
  }
  const helpBtn = document.createElement('button');
  helpBtn.type = 'button';
  helpBtn.className = 'rp-format-help';
  helpBtn.textContent = '?';
  helpBtn.setAttribute('aria-label', '단축키 도움말');
  helpBtn.setAttribute('aria-haspopup', 'dialog');
  helpBtn.title = '단축키 도움말';
  formatBar.appendChild(helpBtn);

  const helpOverlay = document.createElement('div');
  helpOverlay.className = 'rp-help';
  helpOverlay.setAttribute('role', 'dialog');
  helpOverlay.setAttribute('aria-modal', 'true');
  helpOverlay.setAttribute('aria-label', '단축키 도움말');
  helpOverlay.hidden = true;
  const helpBox = document.createElement('div');
  helpBox.className = 'rp-help-box';
  const helpTitle = document.createElement('p');
  helpTitle.className = 'rp-help-title';
  helpTitle.textContent = '단축키';
  const helpTable = document.createElement('table');
  for (const [keys, what] of SHORTCUT_ROWS) {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = keys;
    const td = document.createElement('td');
    td.textContent = what;
    tr.append(th, td);
    helpTable.appendChild(tr);
  }
  const helpClose = document.createElement('button');
  helpClose.type = 'button';
  helpClose.textContent = '닫기';
  helpBox.append(helpTitle, helpTable, helpClose);
  helpOverlay.appendChild(helpBox);
  const openHelp = () => {
    helpOverlay.hidden = false;
    helpClose.focus();
  };
  const closeHelp = () => {
    if (helpOverlay.hidden) return false;
    helpOverlay.hidden = true;
    textarea.focus(); // 531 P-4: 닫은 뒤 편집 영역으로 포커스 복귀
    return true;
  };
  helpBtn.addEventListener('click', openHelp);
  helpClose.addEventListener('click', () => closeHelp());
  helpOverlay.addEventListener('click', (ev) => {
    if (ev.target === helpOverlay) closeHelp();
  });
  // 0039 LOW-537-3: aria-modal 정합. 열려 있는 동안 Tab은 도움말 안에서만 돈다.
  // 0040 LOW-540-2: 포커스가 도움말 밖(body 등)으로 빠져도 잡히도록 document 단계에서 받고,
  // 숨김·비활성 요소는 순환 목록에서 뺀다.
  // 0041 LOW-543-3: CSS display:none / visibility:hidden 으로 숨긴 요소도 순환 목록에서 뺀다.
  const helpShown = (el: HTMLElement) => isShownWithin(el, helpOverlay, (n) => getComputedStyle(n));
  const helpFocusables = () =>
    Array.from(helpBox.querySelectorAll<HTMLElement>('button, [href], [tabindex]:not([tabindex="-1"])')).filter(
      (el) => !el.closest('[hidden]') && !(el as HTMLButtonElement).disabled && helpShown(el),
    );
  // 0041 LOW-543-1: 이름 있는 핸들러로 등록해 mount 해제 함수에서 떼어 낸다.
  // 분리된(언마운트된) 오버레이는 Tab을 가로채지 않는다.
  const onHelpTab = (ev: KeyboardEvent) => {
    if (helpOverlay.hidden || !helpOverlay.isConnected || ev.key !== 'Tab') return;
    const items = helpFocusables();
    if (items.length === 0) {
      ev.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    const outside = !(active instanceof HTMLElement) || !items.includes(active);
    if (outside || (ev.shiftKey ? active === first : active === last)) {
      ev.preventDefault();
      (ev.shiftKey ? last : first).focus();
    }
  };
  document.addEventListener('keydown', onHelpTab);

  // 0097: 버전 기록(0095 저장소 + 0096 컨트롤러). 무료 100% · 게이트 없음. 복원은 본문·판형만 되돌린다.
  const historyCtl = createHistoryController({
    storage: idbHistoryStorage(),
    now: () => Date.now(),
    getCurrent: () => ({ preset, markdown: textarea.value }),
    setCurrent: (next) => {
      userInteracted = true;
      preset = next.preset;
      textarea.value = next.markdown;
      resetZones(); // 0105
      syncPresetButtons();
      triggerCompile();
    },
  });
  // 먼저 읽어 둔 목록 위에만 쓴다(init 전 autoSnapshot이 빈 목록으로 저장소를 덮지 않게).
  const historyReady = historyCtl.init().catch(() => undefined);
  const historyPanel = createHistoryPanel(historyCtl, {
    now: () => Date.now(),
    confirmRemove: () => window.confirm('이 기록을 지울까요?'),
    onStatus: (msg) => {
      statusEl.textContent = msg;
    },
  });
  // 0105: 자유 구역 패널 배선(0099 컨트롤러 + 0100 패널 + 0103 diff). 무료 100% · 게이트 없음 · .rpage·임시 저장에 함께 담는다(1251 배선 A).
  // 구역이 없으면 편집 차단 0. 잠긴 구역을 고친 입력만 직전 본문으로 되돌린다.
  const zoneCtl = createZoneController();
  const zonePanel = createZonePanel(zoneCtl, {
    getSelection: () => ({ start: textarea.selectionStart ?? 0, end: textarea.selectionEnd ?? 0 }),
    textLength: () => textarea.value.length,
    onStatus: (msg) => {
      statusEl.textContent = msg;
    },
    onChange: () => {
      zoneBar.refresh();
      triggerCompile();
    },
    onGo: (z) => {
      textarea.focus();
      textarea.setSelectionRange(z.range.start, z.range.end);
      zoneBar.refresh();
    },
  });
  let zoneText = textarea.value;
  // 0193 (1266 Z-8): 저장된 뒤 바뀐 .rpage는 편집 열 전체를 잠그고 연다. 알림과 달리 사라지지 않는 줄에 푸는 버튼을 둔다.
  const readOnlyBar = document.createElement('div');
  readOnlyBar.className = 'rp-offline-notice rp-readonly-bar';
  readOnlyBar.setAttribute('role', 'status');
  readOnlyBar.hidden = true;
  const readOnlyText = document.createElement('span');
  readOnlyText.textContent = RPAGE_V2_NOTICE.CHANGED;
  const readOnlyBtn = document.createElement('button');
  readOnlyBtn.type = 'button';
  readOnlyBtn.textContent = RPAGE_V2_NOTICE.EDIT;
  readOnlyBar.append(readOnlyText, readOnlyBtn);
  const setReadOnly = (on: boolean): void => {
    editorCol.inert = on;
    readOnlyBar.hidden = !on;
  };
  readOnlyBtn.addEventListener('click', () => {
    setReadOnly(false);
    textarea.focus();
  });
  // 1251 배선 C: 접힌 패널 밖에 늘 보이는 구역 막대(문서 단 수 + 커서가 놓인 구역의 설정).
  const zoneBar = createZoneBar({
    ctl: zoneCtl,
    getText: () => textarea.value,
    getSelection: () => ({ start: textarea.selectionStart ?? 0, end: textarea.selectionEnd ?? 0 }),
    getDocColumns: () => fileColumns,
    setDocColumns: (next) => {
      fileColumns = next;
    },
    onChange: (text) => {
      userInteracted = true;
      if (text !== undefined) {
        textarea.value = text;
        zoneText = text;
        syncReviewAfterInput();
      }
      zonePanel.refresh();
      triggerCompile();
    },
    setCaret: (offset) => textarea.setSelectionRange(offset, offset),
    onStatus: (msg) => {
      statusEl.textContent = msg;
    },
  });
  for (const ev of ['select', 'keyup', 'click', 'focus']) textarea.addEventListener(ev, () => zoneBar.refresh());
  // 0137: 변경 검토 패널 배선(0093 컨트롤러 + 0131). 무료 100% · 게이트 없음 · .rpage 저장 0(메모리만).
  // 체크를 켜면 붙여넣기가 검토 항목으로 올라가고, 되돌리기는 붙여넣기 전 글로 바꾼다. 잠긴 구역을 건드리면 되돌리지 않는다.
  let reviewText = textarea.value;
  const reviewCtl = createReviewController({
    getText: () => textarea.value,
    canSetText: (next) => {
      const d = diffTextEdit(textarea.value, next);
      return !d || !zoneCtl.guard(d.edit);
    },
    setText: (next) => {
      userInteracted = true;
      textarea.value = next;
      reviewText = next; // 컨트롤러가 이미 항목 위치를 옮겼다.
      syncZonesAfterInput();
      triggerCompile();
    },
  });
  const reviewPanel = createReviewPanel(reviewCtl, {
    onStatus: (msg) => {
      statusEl.textContent = msg;
    },
  });
  /** 사용자 입력 뒤 검토 항목 위치를 맞춘다. */
  const syncReviewAfterInput = (): void => {
    const next = textarea.value;
    const d = diffTextEditAt(reviewText, next, textarea.selectionEnd ?? next.length);
    reviewText = next;
    if (!d || reviewCtl.pending().length === 0) return;
    reviewCtl.applyEdit(d.edit, d.insertedLength);
    reviewPanel.refresh();
  };
  let reviewSeq = 0;
  /** 사용자 입력 뒤 호출. 잠긴 구역이면 되돌리고 false. */
  const syncZonesAfterInput = (): boolean => {
    const next = textarea.value;
    if (zoneCtl.rows().length === 0) {
      zoneText = next;
      return true;
    }
    const d = diffTextEditAt(zoneText, next, textarea.selectionEnd ?? next.length);
    if (!d) return true;
    if (zoneCtl.guard(d.edit)) {
      textarea.value = zoneText;
      textarea.setSelectionRange(d.edit.start, d.edit.start);
      statusEl.textContent = ZONE_MESSAGES.BLOCKED;
      return false;
    }
    zoneCtl.applyEdit(d.edit, d.insertedLength);
    zoneText = next;
    zonePanel.refresh();
    zoneBar.refresh();
    return true;
  };
  /** 본문 통째 교체(파일 열기·샘플·기록 복원·삭제) 뒤: 새 문서의 구역(없으면 비움)으로 바꾸고 되돌리기 기록도 비운다. */
  const resetZones = (next?: DocZones): void => {
    setReadOnly(false); // 0193: 읽기 전용은 그 파일에만 적용된다
    fileCreatedAt = undefined;
    zoneCtl.load(next);
    zoneText = textarea.value;
    zonePanel.refresh();
    zoneBar.refresh();
    reviewCtl.clear(); // 0137: 본문 통째 교체면 검토 목록도 비운다.
    reviewText = textarea.value;
    reviewPanel.refresh();
  };
  // 0111: 여백·글자 패널(878 무료 컨트롤). 무료 100% · 게이트 없음. 기존 fileLayout을 바꿔 조판·.rpage 저장에 그대로 싣는다.
  const layoutPanel = createLayoutPanel({
    getLayout: () => fileLayout,
    setLayout: (next) => {
      fileLayout = next;
      triggerCompile();
    },
    onStatus: (msg) => {
      statusEl.textContent = msg;
    },
  });
  // 0141: 가져오기 품질 리포트 + 제목 자동 인식 복구(무료 · 게이트 없음).
  const importReportCtl = createImportReportController({
    getText: () => textarea.value,
    canSetText: (next) => {
      const d = diffTextEdit(textarea.value, next);
      return !d || !zoneCtl.guard(d.edit);
    },
    setText: (next) => {
      userInteracted = true;
      textarea.value = next;
      syncZonesAfterInput();
      syncReviewAfterInput();
      triggerCompile();
    },
  });
  const importReport = createImportReportPanel(importReportCtl, {
    onStatus: (msg) => {
      statusEl.textContent = msg;
    },
    onChange: () => {},
  });
  editorCol.append(formatBar, textarea, historyPanel.el, zonePanel.el, reviewPanel.el); // 0137
  editorCol.append(importReport.el); // 0141
  formatBar.after(zoneBar.el); // 1251 배선 C
  editorCol.append(layoutPanel.el); // 0111
  main.append(editorCol, previewWrap, helpOverlay);

  // 0013c 연결: 목차 패널(353 시안 H1~H3) · Rescue Badge 자리. outlineToHtml은 이스케이프 완료 HTML만 돌려준다.
  const outlinePanel = document.createElement('nav');
  outlinePanel.className = 'rp-outline';
  outlinePanel.setAttribute('aria-label', '목차');
  outlinePanel.hidden = true;
  const outlineCaption = document.createElement('p');
  outlineCaption.className = 'rp-outline-caption';
  const outlineList = document.createElement('div');
  outlinePanel.append(outlineCaption, outlineList);
  previewWrap.prepend(outlinePanel);
  // 0112: 머리글·바닥글·쪽번호 패널(878 무료 컨트롤). 무료 100% · 게이트 없음. 기존 fileHf를 바꿔 조판·.rpage 저장에 그대로 싣는다.
  const hfPanel = createHfPanel({
    getHf: () => fileHf,
    setHf: (next) => {
      fileHf = next;
      triggerCompile();
    },
    onStatus: (msg) => {
      statusEl.textContent = msg;
    },
  });
  editorCol.append(hfPanel.el); // 0112
  // 0142: 찾기·바꾸기(1043 P0-3). 무료 100% · 게이트 없음 · .rpage 저장 0. 잠긴 구역 안 일치는 건너뛰고, 바꾼 자리마다 구역·검토 위치를 옮긴다.
  const findCtl = createFindReplaceController({
    getText: () => textarea.value,
    isLocked: (r) => zoneCtl.guard(r) !== null,
    applyEdit: (r, insert) => {
      if (zoneCtl.guard(r) !== null) return false;
      const v = textarea.value;
      const next = v.slice(0, r.start) + insert + v.slice(r.end);
      userInteracted = true;
      textarea.value = next;
      if (zoneCtl.rows().length > 0) zoneCtl.applyEdit(r, insert.length);
      zoneText = next;
      if (reviewCtl.pending().length > 0) reviewCtl.applyEdit(r, insert.length);
      reviewText = next;
      return true;
    },
    select: (r) => {
      const back = document.activeElement;
      textarea.focus();
      textarea.setSelectionRange(r.start, r.end);
      if (back instanceof HTMLElement && findPanel.el.contains(back)) back.focus();
    },
    done: () => {
      zonePanel.refresh();
      reviewPanel.refresh();
      triggerCompile();
    },
  });
  const findPanel = createFindPanel(findCtl, {
    getSelection: () => ({ start: textarea.selectionStart ?? 0, end: textarea.selectionEnd ?? 0 }),
    onStatus: (msg) => {
      statusEl.textContent = msg;
    },
    onClose: () => textarea.focus(),
    getText: () => textarea.value, // 0144
    makeProbeWorker: () => new Worker(new URL('./find-search.worker.ts', import.meta.url), { type: 'module' }) as unknown as ProbeWorker, // 0144: 1,200 ms 워치독
  });
  const findBtn = document.createElement('button');
  findBtn.type = 'button';
  findBtn.className = 'rp-format-find';
  findBtn.textContent = '찾기';
  findBtn.setAttribute('aria-label', '찾기·바꾸기');
  findBtn.title = '찾기·바꾸기 (Ctrl/⌘+F)';
  findBtn.addEventListener('mousedown', (ev) => ev.preventDefault());
  findBtn.addEventListener('click', () => (findPanel.isOpen() ? findPanel.close() : findPanel.open()));
  formatBar.insertBefore(findBtn, helpBtn);
  editorCol.insertBefore(findPanel.el, textarea); // 0142
  // 0143: 원고 점검 패널(1043 P1 프리플라이트). 무료 100% · 게이트 없음 · .rpage 저장 0. 고침은 잠긴 구역을 건너뛰고 구역·검토 위치를 함께 옮긴다.
  const preflightPanel = createPreflightPanel({
    getText: () => textarea.value,
    isLocked: (r) => zoneCtl.guard(r) !== null,
    applyEdit: (e) => {
      const r = { start: e.start, end: e.end };
      if (zoneCtl.guard(r)) return false;
      const v = textarea.value;
      textarea.value = v.slice(0, e.start) + e.insert + v.slice(e.end);
      zoneCtl.applyEdit(r, e.insert.length);
      reviewCtl.applyEdit(r, e.insert.length);
      zoneText = textarea.value;
      reviewText = textarea.value;
      return true;
    },
    done: () => {
      userInteracted = true;
      zonePanel.refresh();
      reviewPanel.refresh();
      triggerCompile();
    },
    jump: (at) => {
      textarea.focus();
      const end = textarea.value.indexOf('\n', at);
      textarea.setSelectionRange(at, end < 0 ? textarea.value.length : end);
    },
    onStatus: (msg) => {
      statusEl.textContent = msg;
    },
  });
  editorCol.append(preflightPanel.el); // 0143
  let outlineItems: ReturnType<typeof buildOutlinePanel>['items'] = [];
  // 0013h LOW-386-2: PDF iframe 안으로는 이동 불가 → 편집기 제목 줄로 이동(주소창 #은 건드리지 않음, 핸드오프 재해석 0).
  outlineList.addEventListener('click', (ev) => {
    const a = (ev.target as Element | null)?.closest?.('a[href^="#"]');
    if (!a) return;
    ev.preventDefault();
    const r = outlineJumpRange(textarea.value, outlineItems, a.getAttribute('href') ?? '');
    if (!r) return;
    textarea.focus();
    textarea.setSelectionRange(r.start, r.end);
  });
  const badgeSlot = document.createElement('div');
  badgeSlot.className = 'rp-badge-slot';
  let badgeTimer: ReturnType<typeof setTimeout> | null = null;

  // 4) 상태 토스트 (role="alert") & 하단 32px 푸터
  const toast = document.createElement('div');
  toast.className = 'rp-toast';
  toast.setAttribute('role', 'alert');
  toast.hidden = true;

  const footer = document.createElement('footer');
  footer.className = 'rp-footer';
  const statusEl = document.createElement('span');
  statusEl.setAttribute('role', 'status');
  statusEl.setAttribute('aria-live', 'polite');
  statusEl.textContent = '브라우저 로컬 처리 · 준비 중';
  const byteCounter = document.createElement('span');
  byteCounter.className = 'rp-byte-counter'; // 0073 · 752 관찰 1: 모바일 푸터에서 한 줄 유지
  const wipeBtn = document.createElement('button');
  wipeBtn.type = 'button';
  wipeBtn.textContent = '기록 지우기'; // 0068 · 738: 40px 높이에서 한 줄(6자)
  wipeBtn.setAttribute('aria-label', '기기 기록 지우기'); // 접근 이름·e2e 이름 불변(보이는 글자 포함)
  // 0069 · LOW-744-2 (747-Muse): 저장 버튼이 비활성인 이유를 보이는 1줄로 알리고 aria-describedby로 잇는다(모바일은 hover 없음).
  const saveHint = document.createElement('span');
  saveHint.className = 'rp-save-hint';
  saveHint.id = 'rp-save-hint';
  saveHint.hidden = true;
  footer.append(statusEl, saveHint, badgeSlot, byteCounter, wipeBtn);

  shell.append(header, main, toast, footer);
  shell.appendChild(
    createMobileTabs(document, shell, (tab) => {
      if (tab === 'zones') (zonePanel.el as HTMLDetailsElement).open = true;
    }),
  ); // 축6
  root.appendChild(shell);
  theme.set(theme.mode(), false); // 0043: 방금 만든 브랜드 source에 현재 모드 반영

  main.before(readOnlyBar); // 0193: 머리 막대와 편집 영역 사이

  /** 0032 LOW-510-1: 복구 버튼 없는 안내 토스트(저장 실패 등). */
  function showNotice(message: string): void {
    toast.replaceChildren();
    const msg = document.createElement('span');
    msg.textContent = message;
    toast.append(msg);
    toast.hidden = false;
  }

  function showToast(code: ErrorCode, customMsg?: string): void {
    const spec = ERROR_CATALOG[code];
    toast.replaceChildren();
    const msg = document.createElement('span');
    msg.textContent = customMsg ?? spec.ko.title;
    const act = document.createElement('button');
    act.type = 'button';
    act.textContent = spec.ko.action;
    act.addEventListener('click', () => {
      toast.hidden = true;
      if (spec.recovery === 'TRUNCATE_64K') {
        textarea.value = truncateToUtf8Bytes(normalizePaste(textarea.value));
        resetZones(); // 0105
        triggerCompile();
      } else if (spec.recovery === 'RESTART_WORKER' || spec.recovery === 'RELOAD_ASSETS') {
        workerClient.reset();
        triggerCompile();
      } else if (spec.recovery === 'EXPORT_RPAGE') {
        void saveRpageFile();
      }
    });
    toast.append(msg, act);
    toast.hidden = false;
  }

  function updateByteCounter(): void {
    const bytes = ENCODER.encode(normalizePaste(textarea.value)).byteLength; // 100-클로드B §2-4
    byteCounter.textContent = `${bytes.toLocaleString()} / ${MAX_INPUT_BYTES.toLocaleString()} B`;
  }

  function syncPresetButtons(): void {
    // 0079: 눌림 표시는 실제로 조판되는 판형(resolvePreset) 기준. 저장되는 preset id는 그대로 보존한다.
    const shown = resolvePreset(preset, gate.isPro);
    for (const [id, btn] of presetBtns) {
      if (isProPresetId(id)) btn.hidden = !gate.isPro;
      btn.setAttribute('aria-pressed', String(id === shown));
    }
  }

  // 0067 · 736 P1: 오류·삭제 뒤 이전 문서 PDF가 새 파일명으로 저장되지 않게 latestPdf와 저장 버튼을 함께 맞춘다.
  type SaveBlock = 'empty' | 'compiling' | 'error';
  const SAVE_HINT: Record<SaveBlock, string> = {
    empty: '먼저 본문을 입력하면 PDF를 저장할 수 있어요.',
    compiling: '조판 중이에요. 끝나면 저장할 수 있어요.',
    error: '오류를 고치면 다시 저장할 수 있어요.',
  };
  const SAVE_READY_NOTE = '저장해도 원문은 바뀌지 않아요. PDF만 새로 만들어요.';
  function setLatestPdf(pdf: Uint8Array | null, why: SaveBlock = 'empty'): void {
    latestPdf = pdf;
    exportPdfBtn.disabled = pdf === null;
    // 0069: 저장 가능해지면 힌트·연결 제거, 막히면 상태별 이유로 교체
    if (pdf) {
      // 0076 · 766-Muse 2번: 힌트 3종이 없는 저장 가능 상태에서만 원문 무수정 안내(내보내기는 latestPdf 바이트만 저장)
      saveHint.textContent = SAVE_READY_NOTE;
      saveHint.hidden = false;
      exportPdfBtn.removeAttribute('aria-describedby');
      // 0195: 조판은 됐지만 글꼴에 없는 글자가 네모로 찍힌 PDF를 모르고 저장하지 않게 한다.
      const missing = missingGlyphNotice(textarea.value);
      if (missing) {
        saveHint.textContent = missing;
        exportPdfBtn.setAttribute('aria-describedby', saveHint.id);
      }
      saveHint.classList.toggle('rp-save-warn', missing !== null);
    } else {
      saveHint.classList.remove('rp-save-warn');
      saveHint.textContent = SAVE_HINT[why];
      saveHint.hidden = false;
      exportPdfBtn.setAttribute('aria-describedby', saveHint.id);
    }
  }
  setLatestPdf(null); // 0069: 첫 조판 전에는 저장할 PDF가 없으므로 처음부터 비활성 + 이유 표시(클릭 시 무동작이던 것과 결과 동일)

  const controller = new CompileController<CompileResult>(
    (src) => workerClient.compile(src),
    (res) => {
      if (scheduledGen !== wipeGeneration) return; // 112-클로드B R2: wipe 이전 세대 컴파일 결과 무시
      setLatestPdf(res.pdf);
      statusEl.textContent = pendingPresetNotice ?? `브라우저 로컬 처리 · ${Math.round(res.elapsedMs)} ms`;
      pendingPresetNotice = null;
      if (saveQueue.fresh()) doExportPdf(); // 0071: 조판 중 눌린 저장은 최신 PDF로 1회 실행
      if (!env.isIOS) {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = URL.createObjectURL(new Blob([res.pdf as BlobPart], { type: 'application/pdf' }));
        previewFrame.src = previewUrl;
      }
    },
    (status: CompilerStatus, err?: string) => {
      if (scheduledGen !== wipeGeneration) return; // 112-클로드B R2: wipe 이전 세대 상태 콜백 무시
      if (status === 'compiling') statusEl.textContent = '조판 중…';
      if (status === 'error') {
        const code = err && err in ERROR_CATALOG ? (err as ErrorCode) : 'SYNTAX_PARSE_ERROR';
        if (saveQueue.cancel()) statusEl.textContent = SAVE_CANCELLED; // 0071·0072: 오류 시 보관된 저장 폐기 + 약속 문구 잔류 0
        setLatestPdf(null, 'error');
        showToast(code);
      }
    },
    250,
  );

  function updateOutline(): void {
    const view = buildOutlinePanel(textarea.value);
    outlineItems = view.items;
    outlinePanel.hidden = view.empty;
    syncEmptyState(emptyState, textarea.value); // 0176
    outlineCaption.textContent = view.caption;
    outlineList.innerHTML = view.html; // 이스케이프 완료(outlineToHtml), 원문 직접 삽입 0
  }

  function showRescueBadge(badge: ReturnType<typeof cleanPastedText>['badge']): void {
    const el = renderRescueBadge(document as unknown as Parameters<typeof renderRescueBadge>[0], badge);
    if (!el) return;
    badgeSlot.replaceChildren(el as unknown as Node);
    if (badgeTimer) clearTimeout(badgeTimer);
    badgeTimer = setTimeout(() => {
      badgeTimer = null;
      badgeSlot.replaceChildren();
    }, 4_000);
  }

  function triggerCompile(): void {
    updateByteCounter();
    updateOutline();
    toast.hidden = true;
    try {
      const fullTypst = buildDocumentTypst({
        text: textarea.value,
        preset,
        isPro: gate.isPro,
        layout: fileLayout,
        hf: fileHf,
        columns: fileColumns,
        zones: zoneCtl.doc(),
      });
      scheduledGen = wipeGeneration;
      // 0069: 이미 막혀 있을 때만 이유를 갱신(활성 버튼은 건드리지 않음 · LOW-744-1 잠금은 v0.2)
      if (!latestPdf) setLatestPdf(null, textarea.value.trim() ? 'compiling' : 'empty');
      controller.schedule(fullTypst);
      saveQueue.markStale(); // 0071: 이 시점부터 들고 있는 PDF는 원문보다 오래됨
    } catch (err) {
      controller.dispose(); // 0067: 오류 직전에 예약된 이전 본문 컴파일이 뒤늦게 latestPdf를 되살리지 않게 한다.
      if (saveQueue.cancel()) statusEl.textContent = SAVE_CANCELLED; // 0072
      setLatestPdf(null, 'error');
      showToast(asErrorCode(err));
    }
    if (draftTimer) clearTimeout(draftTimer);
    const gen = wipeGeneration;
    draftTimer = setTimeout(async () => {
      draftTimer = null;
      if (gen !== wipeGeneration) return; // 112-클로드B R2: wipe 이후 대기 중 초안 재저장 방지
      const res = await saveDraft(preset, textarea.value, { zones: zoneCtl.doc(), columns: fileColumns });
      if (res === 'STORAGE_QUOTA_EXCEEDED') showToast('STORAGE_QUOTA_EXCEEDED');
      await historyReady;
      if (gen === wipeGeneration && (await historyCtl.autoSnapshot().catch(() => false))) historyPanel.refresh(); // 0097
    }, 800);
  }

  function setPreset(next: PresetId): void {
    userInteracted = true;
    preset = next;
    syncPresetButtons();
    triggerCompile();
    trackEvent('preset_change', { preset: next, src: sourceChannel });
  }

  const proModal = createProModal({
    locale: 'ko',
    checkoutUrl: POLAR_PRO_CHECKOUT_URL,
    onCheckoutOpen: () => {
      trackEvent('checkout_open', { src: sourceChannel });
    },
    onActivateKey: async (rawKey) => {
      const res = await validatePolarLicenseKey(rawKey);
      if (res.active) {
        gate = resolveFeatureGate(true);
        syncPresetButtons(); // 0079: Pro 판형 버튼 노출 + 보존해 둔 Pro preset 복귀
        brandKitPanel.sync(); // 0087
        mergePanel.sync(); // 0138
        triggerCompile();
      }
      return res;
    },
  });

  if (gate.showUpgradeCta) {
    const proBtn = document.createElement('button');
    proBtn.type = 'button';
    proBtn.textContent = 'Pro ($29)';
    proBtn.addEventListener('click', () => {
      trackEvent('pro_cta_click', { src: sourceChannel });
      proModal.open();
    });
    header.insertBefore(proBtn, exportPdfBtn);
  }

  async function guideExternalBrowserOpen(): Promise<void> {
    if (inAppBannerEl) {
      inAppBannerEl.hidden = false;
    }
    const ok = await copyShareableUrl();
    if (bannerCopyBtn) {
      bannerCopyBtn.textContent = ok ? '복사됨' : '링크 복사';
    }
    statusEl.textContent = ok
      ? '링크를 복사했습니다. Safari 또는 Chrome에서 열어 PDF를 저장해 주세요.'
      : buildInAppGuidance(env);
  }

  function doExportPdf(): void {
    if (uiPolicy.pdfToolbarMode === 'inapp_external_open') {
      void guideExternalBrowserOpen();
      return;
    }
    if (!latestPdf) return;
    // 0071 · LOW-744-1: 조판 대기·진행 중이면 직전 문서 PDF를 새 파일명으로 내보내지 않는다.
    // iOS·인앱은 공유/새 창에 사용자 제스처가 필요해 대기열 대신 잠시 막고 0069 '조판 중' 이유를 보인다.
    const req = saveQueue.request(!env.isIOS && !env.isInAppBrowser);
    if (req === 'queued') {
      statusEl.textContent = '조판이 끝나면 바로 저장할게요.';
      return;
    }
    if (req === 'blocked') {
      setLatestPdf(null, 'compiling');
      return;
    }
    void exportPdfWithFallback(latestPdf, buildPdfFilename(textarea.value, preset), env);
    trackEvent('pdf_export_done', {
      preset,
      byteBucket: toByteBucket(ENCODER.encode(normalizePaste(textarea.value)).byteLength),
      src: sourceChannel,
    });
  }

  // 17-3 #471 · 231-피클 AC-2: Clipboard readText 권한 팝업/NotAllowedError 없이 네이티브 paste 처리
  textarea.addEventListener('paste', (e: ClipboardEvent) => {
    const pasted = extractClipboardMarkdown(e.clipboardData);
    if (pasted === null) return;
    e.preventDefault();
    userInteracted = true;
    const cleaned = cleanPastedText(pasted); // 0013c: 붙여넣은 조각만 정리(편집기 전체 재정리 0)
    const before = textarea.value;
    const selStart = textarea.selectionStart ?? before.length;
    const selEnd = textarea.selectionEnd ?? before.length;
    const next = insertTextAtSelection(before, selStart, selEnd, cleaned.markdown);
    textarea.value = next.value;
    textarea.setSelectionRange(next.cursor, next.cursor);
    if (!syncZonesAfterInput()) return; // 0105
    syncReviewAfterInput(); // 0137
    if (reviewPanel.tracking()) {
      // 0137: 붙여넣은 구간을 검토 항목으로 올린다(되돌리면 붙여넣기 전 글로).
      const d = diffTextEdit(before, next.value);
      if (d) {
        const msg = reviewCtl.add({
          id: `paste-${++reviewSeq}`,
          actor: { actorId: 'paste', actorType: 'human', color: 'accent', label: '붙여넣기' },
          range: { start: d.edit.start, end: d.edit.start + d.insertedLength },
          kind: d.edit.end > d.edit.start ? 'replace' : 'insert',
          source: 'paste',
          at: Date.now(),
          removed: before.slice(d.edit.start, d.edit.end),
          inserted: next.value.slice(d.edit.start, d.edit.start + d.insertedLength),
        });
        statusEl.textContent = msg ?? reviewCtl.status();
        reviewPanel.refresh();
      }
    }
    if (!pasteInputTracked && textarea.value.trim().length > 0) {
      pasteInputTracked = true;
      trackEvent('paste_input', { src: sourceChannel });
    }
    triggerCompile();
    showRescueBadge(cleaned.badge);
  });

  textarea.addEventListener('input', () => {
    if (!syncZonesAfterInput()) return; // 0105: 잠긴 구역 입력은 되돌리고 컴파일 0
    syncReviewAfterInput(); // 0137
    userInteracted = true;
    if (!pasteInputTracked && textarea.value.trim().length > 0) {
      pasteInputTracked = true;
      trackEvent('paste_input', { src: sourceChannel }); // #307 퍼널: 최초 입력·붙여넣기 1회만
    }
    triggerCompile();
    findPanel.refresh(); // 0142: 입력 뒤 N/M 다시 세기
  });
  exportPdfBtn.addEventListener('click', doExportPdf);
  inAppExternalBtn.addEventListener('click', () => {
    void guideExternalBrowserOpen();
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    if (isRejectedOfficeName(file.name)) {
      // 0158 MED-1114-1: .docm 등은 importLocalFile 텍스트 경로로 폴스루하지 않는다. 원고·초안 무터치.
      fileInput.value = '';
      showToast('UNSUPPORTED_BROWSER', OFFICE_IMPORT_MESSAGES.REJECTED);
      return;
    }
    if (/\.pdf$/i.test(file.name)) {
      // 기둥2: PDF는 글만 옮긴다. 실패하면 던지고 원문은 건드리지 않는다.
      try {
        statusEl.textContent = OFFICE_IMPORT_MESSAGES.READING;
        const markdown = await pdfToMarkdown(new Uint8Array(await file.arrayBuffer()));
        userInteracted = true;
        fileMeta = undefined;
        fileLayout = undefined;
        fileHf = undefined;
        fileColumns = undefined;
        layoutPanel.refresh();
        textarea.value = markdown;
        resetZones();
        triggerCompile();
        hfPanel.refresh();
        const quiet = importReport.show(markdown, { textOnly: true });
        const done = OFFICE_IMPORT_MESSAGES.DONE(file.name);
        statusEl.textContent = quiet ? `${done} ${quiet}` : done;
      } catch (err) {
        statusEl.textContent = '';
        showNotice(err instanceof Error ? err.message : FILE_OPEN_FAILED);
      } finally {
        fileInput.value = '';
      }
      return;
    }
    if (isOfficeImportName(file.name)) {
      // 0139: .hwpx·.pptx는 본문 글만 옮긴다. 서식·meta·layout·hf는 기본값으로 돌린다.
      try {
        statusEl.textContent = OFFICE_IMPORT_MESSAGES.READING;
        let raw: DocImportResult | null = null; // 0141: 리포트 신호(잘림 · 외부 연결)만 읽는다
        const out = await importOfficeFile(file, file.name, async (f, n) => {
          raw = await parseLocalOfficeDocumentInWorker(f, n, { truncateToTypstLimit: true, hwpxAdapter: createHwp5Adapter() });
          return raw;
        });
        if (!out.ok) {
          statusEl.textContent = '';
          if (out.noticeOnly) showNotice(out.message); // 0148 OBS-1066-1: 64 KB 절단 버튼 없이 안내만
          else showToast(out.code, out.message);
          return;
        }
        userInteracted = true;
        fileMeta = undefined;
        fileLayout = undefined;
        fileHf = undefined;
        fileColumns = undefined;
        layoutPanel.refresh(); // 0111
        textarea.value = out.markdown;
        resetZones(); // 0105
        triggerCompile();
        hfPanel.refresh(); // 0112
        const sig = raw as DocImportResult | null;
        const quiet = importReport.show(out.markdown, {
          truncated: Boolean(sig?.ok && sig.truncated),
          externalLinks: sig?.ok ? sig.externalRelCount : 0,
          textOnly: true,
        }); // 0141
        statusEl.textContent = quiet ? `${out.message} ${quiet}` : out.message;
      } finally {
        fileInput.value = '';
      }
      return;
    }
    try {
      const imported = await importLocalFile(file);
      userInteracted = true;
      if (imported.preset) preset = imported.preset;
      fileMeta = imported.meta; // 0038: 화면 노출 0, 다음 .rpage 저장에 그대로 싣기만
      fileLayout = imported.layout; // 0081: .md/.txt는 없음 -> 기본값 복귀
      fileColumns = imported.columns;
      fileHf = imported.hf;
      layoutPanel.refresh(); // 0111
      pendingPresetNotice = proFallbackNotice(preset, gate.isPro);
      syncPresetButtons();
      textarea.value = imported.markdown;
      resetZones(imported.zones); // 0105 · 1251 배선 A
      fileCreatedAt = imported.createdAt;
      triggerCompile();
      hfPanel.refresh(); // 0112
      if (imported.integrity === 'mismatch') setReadOnly(true);
      else if (imported.hasUnread) showNotice(RPAGE_V2_NOTICE.UNREAD);
      if (/\.(md|txt|html?)$/i.test(file.name)) {
        const quiet = importReport.show(imported.markdown); // 0141: .md·.txt도 같은 요약 · 0172 .html
        if (quiet) statusEl.textContent = `${file.name} 파일을 불러왔습니다. ${quiet}`;
      } else {
        importReport.hide();
      }
    } catch (err) {
      showToast('SYNTAX_PARSE_ERROR', err instanceof Error ? err.message : FILE_OPEN_FAILED);
    } finally {
      fileInput.value = '';
    }
  });

  wipeBtn.addEventListener('click', async () => {
    // 112-클로드B R2: 대기 중 초안 저장·진행 중 컴파일 결과·미리보기 잔존을 모두 막는다.
    wipeGeneration += 1;
    if (draftTimer) {
      clearTimeout(draftTimer);
      draftTimer = null;
    }
    controller.dispose(); // 대기 중 디바운스·진행 중 컴파일 콜백의 seq 무효화
    saveQueue.cancel(); // 0071
    workerClient.reset(); // 진행 중 컴파일 즉시 중단(P3: WORKER_RESET으로 watchdog 즉시 정리)
    // 115-클로드B P2: await 전에 편집기를 잠그고 비워 wipe 중 입력 경합을 막는다.
    // 137-클로드 LOW-2: 삭제 실패 시 화면만 비는 상태를 막기 위해 직전 본문을 보관한다.
    const previousText = textarea.value;
    const previousZones = zoneCtl.doc();
    textarea.disabled = true;
    wipeBtn.disabled = true;
    textarea.value = '';
    resetZones(); // 0105
    try {
      await wipeAllLocalData();
      theme.set('system', false); // 0043: localStorage.clear()가 rp-theme도 지웠으니 화면도 시스템으로
      fileMeta = undefined;
      fileColumns = undefined;
      zoneBar.refresh();
      setLatestPdf(null);
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        previewUrl = null;
      }
      previewFrame.removeAttribute('src');
      updateByteCounter();
      await historyCtl.init().catch(() => undefined); // 0097: 지운 DB를 다시 읽어 목록도 비운다
      historyPanel.refresh();
      brandKitPanel.sync(); // 0182 (MED-1235-1): 지운 브랜드 키트 목록도 비운다(패널이 펼쳐져 있을 때만 다시 읽음)
      statusEl.textContent = '이 기기의 임시 기록을 모두 지웠습니다.';
    } catch {
      // 137-클로드 LOW-2 · 138-클로드B · #337 문구: 삭제 성공 오인을 막기 위해 직전 본문 복원 + 에러 토스트
      textarea.value = previousText;
      resetZones(previousZones); // 0105
      triggerCompile();
      showToast('STORAGE_QUOTA_EXCEEDED', '로컬 기록 삭제에 실패해 기존 내용을 복원했습니다. 브라우저 저장소 권한을 확인한 뒤 다시 시도해 주세요.');
    } finally {
      textarea.disabled = false;
      wipeBtn.disabled = false;
    }
  });

  // 단축키 (#278 + 0037): Cmd/Ctrl+B·I(편집 영역), Cmd/Ctrl+S, Cmd/Ctrl+Enter, Alt+1/2/3, Esc
  const onKeyDown = (e: KeyboardEvent) => {
    const mod = e.metaKey || e.ctrlKey;
    const fmt = e.target === textarea ? formatFromKey(e) : null; // 0037: 편집 영역 안에서만 B·I
    const mv = e.target === textarea ? lineMoveFromKey(e) : null; // 0163: 편집 영역 안에서만 Alt+↑/↓
    if (fmt) {
      e.preventDefault();
      runFormat(fmt);
    } else if (mv) {
      e.preventDefault();
      const ed = textarea.disabled ? null : lineMoveEdit(mv, textarea.value, textarea.selectionStart ?? 0, textarea.selectionEnd ?? 0);
      if (ed) applyEdit(ed);
    } else if (mod && e.altKey && e.code === 'KeyZ') {
      e.preventDefault(); // 1251 배선 C: 글 되돌리기(Ctrl/⌘+Z)와 겹치지 않는 구역 전용 단축키
      zoneBar.history(e.shiftKey ? 'redo' : 'undo');
    } else if (mod && !e.altKey && e.key.toLowerCase() === 'f' && (e.target === textarea || findPanel.el.contains(e.target as Node))) {
      e.preventDefault(); // 0142: 편집 영역·찾기 패널 안에서만 가로챈다(그 밖은 브라우저 찾기 그대로)
      findPanel.open();
    } else if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      doExportPdf();
    } else if (mod && e.key === 'Enter') {
      e.preventDefault();
      triggerCompile();
    } else {
      const altPreset = presetFromAltKey(e); // P1: altKey && !ctrlKey && !metaKey 가드
      if (altPreset) {
        e.preventDefault();
        setPreset(altPreset);
      } else if (e.key === 'Escape') {
        if (!closeHelp()) toast.hidden = true;
      }
    }
  };

  // 초기 상태: 180 P-A1 샘플 프리필 쿼리(?preset=&sample=&src=)가 있으면 우선 적용하고, 없으면 첫 3초 샘플(#240/#273)을 렌더한다.
  // (#314 R1: load 이벤트 직후 Alt+숫자 전환이나 프리필 진입이 초안 복원 콜백에 덮여 사라지는 경합 방지)
  const handoffApplied = handoff.text !== null;
  const prefillApplied = prefill.sampleDoc !== null || handoffApplied;
  if (handoff.text !== null) {
    // 322 §2: 확장·런처 원문이 샘플·초안보다 우선. 원문은 편집기에만 두고 기록·전송 0.
    preset = prefill.preset ?? SAMPLE_DOCS[0].id;
    textarea.value = handoff.text;
  } else if (prefill.sampleDoc) {
    preset = prefill.preset ?? prefill.sampleDoc.id;
    textarea.value = prefill.sampleDoc.markdown;
  } else {
    preset = prefill.preset ?? SAMPLE_DOCS[0].id;
    textarea.value = SAMPLE_DOCS[0].markdown;
  }
  syncPresetButtons();
  triggerCompile();
  // LOW-379-1: 64 KiB 초과는 TRUNCATE_64K 안내와 같은 토스트로 알린다(무안내 0). triggerCompile이 토스트를 닫으므로 그 뒤에 띄운다.
  if (handoff.truncated) {
    showToast('INPUT_TOO_LARGE', '보낸 글이 64 KB를 넘어 앞 64 KB만 불러왔어요.');
  } else if (handoff.tooLarge) {
    showToast('INPUT_TOO_LARGE', '보낸 글이 너무 커서 불러오지 못했어요. 64 KB 이하로 나눠 보내 주세요.');
  }
  trackEvent('page_view', { src: sourceChannel });
  if (prefill.sampleDoc) {
    trackEvent('sample_load', {
      preset,
      via: 'prefill',
      sample: prefill.sampleDoc.slug,
      src: sourceChannel,
    });
  }
  window.addEventListener('keydown', onKeyDown);

  let draftRestored = false;
  const saved = await loadDraft();
  if (!userInteracted && !prefillApplied && saved && saved.markdown.trim()) {
    preset = saved.preset;
    textarea.value = saved.markdown;
    fileColumns = parseColumns(saved.columns);
    resetZones(parseZones(saved.zones, saved.markdown.length)); // 0105 · 1251 배선 A
    draftRestored = true;
    pendingPresetNotice = proFallbackNotice(preset, gate.isPro);
    syncPresetButtons();
    triggerCompile();
  }
  if (!draftRestored && !userInteracted) resetZones(); // 0105: 초기 본문(샘플·핸드오프) 기준. 복원한 구역은 지우지 않는다
  await historyReady; // 0097: 저장소 실패는 편집을 막지 않는다
  historyPanel.refresh();

  return () => {
    window.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('keydown', onHelpTab); // 0041 LOW-543-1
    helpOverlay.hidden = true;
    if (draftTimer) clearTimeout(draftTimer);
    if (badgeTimer) clearTimeout(badgeTimer);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    proModal.destroy();
    themeToggle.dispose();
    controller.dispose();
    workerClient.reset();
  };
}
