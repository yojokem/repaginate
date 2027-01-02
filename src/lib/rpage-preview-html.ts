// 0193 (축1 · 1266 Z-6): .rpage 안 preview.html. Repaginate 없이 브라우저만으로 읽는 정적 문서.
// - 스크립트 0 · 외부 주소 불러오기 0 · 모든 글자 이스케이프 · CSP meta로 한 겹 더 막는다. 앱은 이 파일을 열지 않는다.
import type { Block, DocumentIR, Inline } from '../ir/types';

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ESC[c]);

const CSS = `:root{color-scheme:light dark}body{margin:0;background:#fafafa;color:#111113;font:16px/1.7 system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR","Hiragino Sans",sans-serif;word-break:keep-all;overflow-wrap:anywhere}
main{max-width:820px;margin:0 auto;padding:40px 20px}section{column-gap:28px;margin:0 0 1.2em}h1,h2,h3,h4{line-height:1.35;margin:1.2em 0 .5em;break-after:avoid}section>:first-child{margin-top:0}
pre{overflow-x:auto;padding:12px;border:1px solid #e3e3e6;border-radius:6px;white-space:pre-wrap}table{border-collapse:collapse;margin:1em 0}th,td{border:1px solid #b8b8bf;padding:6px 10px;text-align:left}
blockquote{margin:1em 0;padding-left:14px;border-left:3px solid #b8b8bf}ul.t{list-style:none;padding-left:1em}hr{border:0;border-top:1px solid #e3e3e6}.n{font-size:.85em;color:#4a4a52}
@media(max-width:640px){section{column-count:1!important}}@media(prefers-color-scheme:dark){body{background:#111113;color:#fafafa}.n{color:#a1a1aa}}@media print{hr.p{break-after:page;border:0}}`;

function inlines(list: readonly Inline[] | undefined, notes: string[]): string {
  return (list ?? [])
    .map((i) => {
      const t = esc(i.text);
      if (i.marks?.includes('footnote')) {
        notes.push(t);
        return `<sup>${notes.length}</sup>`;
      }
      if (i.marks?.includes('code')) return `<code>${t}</code>`;
      if (i.marks?.includes('bold')) return `<strong>${t}</strong>`;
      if (i.marks?.includes('italic')) return `<em>${t}</em>`;
      if (i.marks?.includes('link') && i.href && /^(https?:\/\/|mailto:)/i.test(i.href)) return `<a href="${esc(i.href)}" rel="noopener noreferrer">${t}</a>`;
      return t;
    })
    .join('');
}

function block(b: Block, notes: string[]): string {
  switch (b.type) {
    case 'heading': {
      const n = Math.min(4, Math.max(1, b.level ?? 1));
      return `<h${n}>${inlines(b.inlines, notes)}</h${n}>`;
    }
    case 'paragraph':
      return `<p>${inlines(b.inlines, notes)}</p>`;
    case 'quote':
      return `<blockquote>${inlines(b.inlines, notes)}</blockquote>`;
    case 'code':
      return `<pre><code>${esc(b.code ?? '')}</code></pre>`;
    case 'rule':
      return '<hr>';
    case 'pagebreak':
      return '<hr class="p">';
    case 'list': {
      const items = b.items ?? [];
      const tag = b.ordered ? 'ol' : 'ul';
      const li = items.map((it) => `<li${it.depth ? ` style="margin-left:${Math.min(5, it.depth) * 1.4}em"` : ''}>${it.checked === undefined ? '' : it.checked ? '☑ ' : '☐ '}${inlines(it.inlines, notes)}</li>`);
      return `<${tag}${items.some((it) => it.checked !== undefined) ? ' class="t"' : ''}>${li.join('')}</${tag}>`;
    }
    case 'table':
      return `<table>${(b.rows ?? [])
        .map((r, i) => `<tr>${r.map((c, k) => { const t = i === 0 ? 'th' : 'td'; const a = b.align?.[k]; return `<${t}${a === 'center' || a === 'right' ? ` style="text-align:${a}"` : ''}>${inlines(c, notes)}</${t}>`; }).join('')}</tr>`)
        .join('')}</table>`;
    default:
      return '';
  }
}

export function renderPreviewHtml(ir: DocumentIR, opts: { title: string; language: string; columns: number }): string {
  const notes: string[] = [];
  const body = [...ir.zones]
    .sort((a, b) => a.order - b.order)
    .map((z) => {
      const n = z.layout?.columns ?? opts.columns;
      return `<section${n > 1 ? ` style="column-count:${Math.min(4, Math.floor(n))}"` : ''}>${z.blocks.map((b) => block(b, notes)).join('\n')}</section>`;
    })
    .join('\n');
  const foot = notes.length ? `<hr><ol class="n">${notes.map((t) => `<li>${t}</li>`).join('')}</ol>` : '';
  const lang = ['ko', 'en', 'ja'].includes(opts.language) ? opts.language : 'ko';
  return `<!DOCTYPE html>
<html lang="${lang}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(opts.title)}</title><style>${CSS}</style></head>
<body><main>
${body}
${foot}
</main></body></html>
`;
}
