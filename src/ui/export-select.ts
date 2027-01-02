// 기둥2: 'PDF 저장' 옆의 'Word·한글' 내보내기. 파일은 브라우저에서 만들어 바로 내려받는다(서버 전송 0).
import { markdownToDocx } from '../lib/doc-export/docx';
import { markdownToHwpx } from '../lib/doc-export/hwpx';

export const EXPORT_FORMATS = [
  { ext: 'docx', label: 'Word(.docx)', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', build: markdownToDocx },
  { ext: 'hwpx', label: '한글(.hwpx)', type: 'application/hwp+zip', build: markdownToHwpx },
] as const;

export const EXPORT_MESSAGES = {
  EMPTY: '내보낼 글이 없어요.',
  DONE: (ext: string): string => `.${ext} 파일을 저장했어요. 제목·목록·표·굵게만 옮기고 쪽 모양은 옮기지 않아요.`,
} as const;

export function createExportSelect(getMarkdown: () => string, notify: (message: string) => void): HTMLSelectElement {
  const select = document.createElement('select');
  select.className = 'rp-export';
  select.setAttribute('aria-label', '다른 형식으로 저장');
  select.append(new Option('다른 형식', ''), ...EXPORT_FORMATS.map((f) => new Option(f.label, f.ext)));
  select.addEventListener('change', () => {
    const format = EXPORT_FORMATS.find((f) => f.ext === select.value);
    select.value = '';
    if (!format) return;
    const markdown = getMarkdown();
    if (!markdown.trim()) { notify(EXPORT_MESSAGES.EMPTY); return; }
    const url = URL.createObjectURL(new Blob([format.build(markdown) as BlobPart], { type: format.type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `repaginate-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.${format.ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000); // Safari 즉시 해제 시 0바이트 다운로드 방지
    notify(EXPORT_MESSAGES.DONE(format.ext));
  });
  return select;
}
