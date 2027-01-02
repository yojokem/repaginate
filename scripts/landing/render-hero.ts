// 0171(가칭) 1169·1173 §2-3: 랜딩 히어로 실물 미리보기 생성기.
// 실제 Repaginate 조판 경로(markdownToTypst + buildTypstPreamble('2col'))를 typst.ts node compiler로 PDF로 짜고,
// poppler pdftoppm으로 1x(360px)·2x(720px) PNG를 뽑는다. 손으로 그린 목업이 아니라 엔진 산출물 그대로(182 §5 준수).
// usage: bash scripts/fonts/fetch-and-build.sh && npx vite-node scripts/landing/render-hero.ts   (poppler-utils 필요)
import { NodeCompiler } from '@myriaddreamin/typst-ts-node-compiler';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { markdownToTypst } from '../../src/core/transpile';
import { buildTypstPreamble } from '../../src/templates/presets';

const md = readFileSync('scripts/landing/hero-sample.md', 'utf8');
const src = `${buildTypstPreamble('2col', false)}\n${markdownToTypst(md)}`;
const compiler = NodeCompiler.create({ fontArgs: [{ fontPaths: ['public/fonts'] }] });
const tmp = mkdtempSync(join(tmpdir(), 'rp-hero-'));
const pdf = join(tmp, 'hero.pdf');
writeFileSync(pdf, compiler.pdf({ mainFileContent: src }));
mkdirSync('public/landing', { recursive: true });
for (const [w, name] of [[360, 'hero-2col.png'], [720, 'hero-2col@2x.png']] as const) {
  const base = join(tmp, String(w));
  execFileSync('pdftoppm', ['-png', '-gray', '-singlefile', '-f', '1', '-l', '1', '-scale-to-x', String(w), '-scale-to-y', '-1', pdf, base]);
  renameSync(`${base}.png`, join('public/landing', name));
  console.log(`public/landing/${name}`);
}
rmSync(tmp, { recursive: true, force: true });
