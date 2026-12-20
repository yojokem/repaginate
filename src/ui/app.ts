import { ERROR_CATALOG, type ErrorCode } from '../lib/errors';
import { markdownToTypst, MAX_INPUT_BYTES } from '../core/transpile';
import { normalizePaste } from '../normalizePaste';
import { exportRpage, importLocalFile, type PresetId } from '../lib/rpage-io';
import { loadDraft, saveDraft, wipeAllLocalData } from '../lib/draft-store';
import { buildTypstPreamble } from '../templates/presets';
import { CompileController, type CompilerStatus } from '../lib/compile-controller';
import { TypstWorkerClient, type CompileResult } from '../worker/client';
import { SAMPLE_DOCS } from '../data/samples';
import { buildPdfFilename, detectMobileEnv, triggerPdfExport } from '../lib/mobile-env';
import { resolveFeatureGate } from './pro-modal';
import { trackEvent, toByteBucket } from '../lib/analytics';

const ENCODER = new TextEncoder();
const PRESET_ORDER: readonly PresetId[] = ['2col', 'outline', 'report'];
const PRESET_LABELS: Record<PresetId, string> = {
  '2col': '2단 요약',
  outline: '개조식',
  report: 'A4 리포트',
};

// 112-클로드B R1: macOS Option+1/2/3은 e.key가 ¡™£ 등 특수문자로 들어오므로 물리 키 e.code로 판별한다.
const DIGIT_CODES = ['Digit1', 'Digit2', 'Digit3'] as const;
export function presetFromAltDigitCode(code: string): PresetId | null {
  const idx = (DIGIT_CODES as readonly string[]).indexOf(code);
  return idx === -1 ? null : PRESET_ORDER[idx];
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

export async function mountRepaginateApp(root: HTMLElement): Promise<() => void> {
  const env = detectMobileEnv();
  const gate = resolveFeatureGate(false); // v0.1: 무료 단일 버전
  const workerClient = new TypstWorkerClient();

  let preset: PresetId = '2col';
  let latestPdf: Uint8Array | null = null;
  let previewUrl: string | null = null;
  let draftTimer: ReturnType<typeof setTimeout> | null = null;
  let wipeGeneration = 0; // 112-클로드B R2: wipe 클릭 시 증가 → 이전 세대 컴파일 콜백·초안 저장 무시
  let scheduledGen = 0;
  let pasteInputTracked = false;

  root.replaceChildren();
  const shell = document.createElement('div');
  shell.className = 'rp-shell';

  // 1) 모바일 인앱 브라우저 1줄 배너 (#272)
  if (env.isInAppBrowser) {
    const banner = document.createElement('div');
    banner.className = 'rp-iab-banner';
    banner.setAttribute('role', 'note');
    banner.textContent = '인앱 브라우저에서는 PDF 저장이 제한될 수 있어요. 우측 상단 ⋯ → Safari/Chrome으로 열어 주세요.';
    const close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('aria-label', '배너 닫기');
    close.textContent = '×';
    close.addEventListener('click', () => banner.remove());
    banner.appendChild(close);
    shell.appendChild(banner);
  }

  // 2) 상단 48px 단일 툴바 (5요소 상한: 브랜드·프리셋3·샘플·.rpage·PDF 저장)
  const header = document.createElement('header');
  header.className = 'rp-toolbar';
  const brand = document.createElement('strong');
  brand.textContent = 'Repaginate';

  const presetGroup = document.createElement('div');
  presetGroup.setAttribute('role', 'group');
  presetGroup.setAttribute('aria-label', '조판 프리셋');
  const presetBtns = new Map<PresetId, HTMLButtonElement>();
  for (const id of PRESET_ORDER) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = PRESET_LABELS[id];
    btn.setAttribute('aria-pressed', String(id === preset));
    btn.addEventListener('click', () => setPreset(id));
    presetBtns.set(id, btn);
    presetGroup.appendChild(btn);
  }

  const sampleGroup = document.createElement('div');
  for (const s of SAMPLE_DOCS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = s.label;
    btn.addEventListener('click', () => {
      preset = s.id;
      syncPresetButtons();
      textarea.value = s.markdown;
      triggerCompile();
      trackEvent('sample_load', { preset: s.id });
    });
    sampleGroup.appendChild(btn);
  }

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.rpage,.md,.txt';
  fileInput.hidden = true;
  const openBtn = document.createElement('button');
  openBtn.type = 'button';
  openBtn.textContent = '열기';
  openBtn.addEventListener('click', () => fileInput.click());
  const saveRpageBtn = document.createElement('button');
  saveRpageBtn.type = 'button';
  saveRpageBtn.textContent = '.rpage 저장';
  saveRpageBtn.addEventListener('click', () => {
    exportRpage(preset, textarea.value);
    trackEvent('rpage_save', { preset });
  });

  const exportPdfBtn = document.createElement('button');
  exportPdfBtn.type = 'button';
  exportPdfBtn.className = 'rp-primary';
  exportPdfBtn.textContent = 'PDF 저장';

  header.append(brand, presetGroup, sampleGroup, openBtn, fileInput, saveRpageBtn, exportPdfBtn);

  // 3) 본문 워크스페이스 (네이티브 <textarea> + A4 미리보기 data-testid="preview-canvas")
  const main = document.createElement('main');
  main.className = 'rp-workspace';
  const textarea = document.createElement('textarea');
  textarea.className = 'rp-editor';
  textarea.setAttribute('aria-label', '노션·마크다운 입력');
  textarea.placeholder = '노션이나 텍스트를 붙여넣으세요…';

  const previewWrap = document.createElement('section');
  previewWrap.className = 'rp-preview';
  previewWrap.dataset.testid = 'preview-canvas'; // #280 Playwright E2E 계약
  const previewFrame = document.createElement('iframe');
  previewFrame.title = 'A4 PDF 미리보기';
  if (!env.isIOS) {
    previewWrap.appendChild(previewFrame);
  } else {
    const iosNote = document.createElement('p');
    iosNote.textContent = 'iOS Safari에서는 [PDF 저장]을 눌러 전체 페이지를 확인·저장할 수 있어요.';
    previewWrap.appendChild(iosNote);
  }
  main.append(textarea, previewWrap);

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
  const wipeBtn = document.createElement('button');
  wipeBtn.type = 'button';
  wipeBtn.textContent = '기기 기록 지우기';
  footer.append(statusEl, byteCounter, wipeBtn);

  shell.append(header, main, toast, footer);
  root.appendChild(shell);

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
        triggerCompile();
      } else if (spec.recovery === 'RESTART_WORKER' || spec.recovery === 'RELOAD_ASSETS') {
        workerClient.reset();
        triggerCompile();
      } else if (spec.recovery === 'EXPORT_RPAGE') {
        exportRpage(preset, textarea.value);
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
    for (const [id, btn] of presetBtns) {
      btn.setAttribute('aria-pressed', String(id === preset));
    }
  }

  const controller = new CompileController<CompileResult>(
    (src) => workerClient.compile(src),
    (res) => {
      if (scheduledGen !== wipeGeneration) return; // 112-클로드B R2: wipe 이전 세대 컴파일 결과 무시
      latestPdf = res.pdf;
      statusEl.textContent = `브라우저 로컬 처리 · ${Math.round(res.elapsedMs)} ms`;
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
        showToast(code);
      }
    },
    250,
  );

  function triggerCompile(): void {
    updateByteCounter();
    toast.hidden = true;
    try {
      const body = markdownToTypst(textarea.value);
      const fullTypst = `${buildTypstPreamble(preset, gate.isPro)}\n${body}`;
      scheduledGen = wipeGeneration;
      controller.schedule(fullTypst);
    } catch (err) {
      showToast(asErrorCode(err));
    }
    if (draftTimer) clearTimeout(draftTimer);
    const gen = wipeGeneration;
    draftTimer = setTimeout(async () => {
      draftTimer = null;
      if (gen !== wipeGeneration) return; // 112-클로드B R2: wipe 이후 대기 중 초안 재저장 방지
      const res = await saveDraft(preset, textarea.value);
      if (res === 'STORAGE_QUOTA_EXCEEDED') showToast('STORAGE_QUOTA_EXCEEDED');
    }, 800);
  }

  function setPreset(next: PresetId): void {
    preset = next;
    syncPresetButtons();
    triggerCompile();
    trackEvent('preset_change', { preset: next });
  }

  function doExportPdf(): void {
    if (!latestPdf) return;
    triggerPdfExport(latestPdf, buildPdfFilename(textarea.value, preset), env);
    trackEvent('pdf_export_done', {
      preset,
      byteBucket: toByteBucket(ENCODER.encode(normalizePaste(textarea.value)).byteLength),
    });
  }

  textarea.addEventListener('input', () => {
    if (!pasteInputTracked && textarea.value.trim().length > 0) {
      pasteInputTracked = true;
      trackEvent('paste_input'); // #307 퍼널: 최초 입력·붙여넣기 1회만
    }
    triggerCompile();
  });
  exportPdfBtn.addEventListener('click', doExportPdf);

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      const imported = await importLocalFile(file);
      if (imported.preset) preset = imported.preset;
      syncPresetButtons();
      textarea.value = imported.markdown;
      triggerCompile();
    } catch (err) {
      showToast('SYNTAX_PARSE_ERROR', err instanceof Error ? err.message : '파일을 불러올 수 없습니다.');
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
    workerClient.reset(); // 진행 중 컴파일 즉시 중단
    try {
      await wipeAllLocalData();
      textarea.value = '';
      latestPdf = null;
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        previewUrl = null;
      }
      previewFrame.removeAttribute('src');
      updateByteCounter();
      statusEl.textContent = '이 기기의 임시 기록을 모두 지웠습니다.';
    } catch {
      showToast('STORAGE_QUOTA_EXCEEDED', '다른 Repaginate 탭을 닫은 뒤 다시 시도해 주세요.');
    }
  });

  // 단축키 4종 (#278): Cmd/Ctrl+S, Cmd/Ctrl+Enter, Alt+1/2/3, Esc
  const onKeyDown = (e: KeyboardEvent) => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      doExportPdf();
    } else if (mod && e.key === 'Enter') {
      e.preventDefault();
      triggerCompile();
    } else if (e.altKey) {
      const altPreset = presetFromAltDigitCode(e.code);
      if (altPreset) {
        e.preventDefault();
        setPreset(altPreset);
      }
    } else if (e.key === 'Escape') {
      toast.hidden = true;
    }
  };
  window.addEventListener('keydown', onKeyDown);

  // 초기 복원: IndexedDB 초안 없으면 첫 3초 샘플(#240/#273) 자동 로드
  const saved = await loadDraft();
  if (saved && saved.markdown.trim()) {
    preset = saved.preset;
    textarea.value = saved.markdown;
  } else {
    preset = SAMPLE_DOCS[0].id;
    textarea.value = SAMPLE_DOCS[0].markdown;
  }
  syncPresetButtons();
  triggerCompile();
  trackEvent('page_view');

  return () => {
    window.removeEventListener('keydown', onKeyDown);
    if (draftTimer) clearTimeout(draftTimer);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    controller.dispose();
    workerClient.reset();
  };
}
