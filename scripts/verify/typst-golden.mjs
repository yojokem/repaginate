// usage: node scripts/verify/typst-golden.mjs [--update]
// 405 v3 (416-클로드): typst.ts 0.7.0 node compiler, public/fonts only (no system fonts).
// Needs: public/fonts (bash scripts/fonts/fetch-and-build.sh), poppler pdfinfo/pdftotext/pdffonts.
import { NodeCompiler } from '@myriaddreamin/typst-ts-node-compiler';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

const DIR = 'tests/golden/typst';
const OUT = `${DIR}/out`;
const CASES = [
  { id: '0007-two-col', pages: 2 },
  { id: '0008-summary-card', pages: 1 },
  { id: '0011-hwp5-escape', pages: 1 },
  { id: 'G07', src: 'tests/golden/G07.typ', pages: 10, pagesOnly: true },
  { id: 'G11', src: 'tests/golden/G11.typ', pages: 10, pagesOnly: true },
  { id: '0018-recovery-card-dummy', pages: 1, pagesOnly: true },
  { id: '0018-recovery-card-maxkey', pages: 1, pagesOnly: true },
  { id: '0019-t1-report', pages: 1, pagesOnly: true },
  { id: '0020-t2-meeting', pages: 1, pagesOnly: true },
  { id: '0021-t3-resume', pages: 1, pagesOnly: true },
];
const FONT_ALLOW = [/^([A-Z]{6}\+)?RepaginateSansKR-/, /^([A-Z]{6}\+)?DejaVuSansMono/];
const update = process.argv.includes('--update');

if (!existsSync('public/fonts/RepaginateSansKR-Regular.ttf')) {
  console.error('FAIL: public/fonts missing (run: bash scripts/fonts/fetch-and-build.sh)');
  process.exit(1);
}
// LOW-440-2: fresh compiler per compile so the 2nd run shares no cache with the 1st.
const newCompiler = () => NodeCompiler.create({ fontArgs: [{ fontPaths: ['public/fonts'] }] });
const sh = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const compile = (src, p) => {
  writeFileSync(p, newCompiler().pdf({ mainFileContent: src }));
  return sh('pdftotext', ['-layout', p, '-']).replace(/[ \t]+$/gm, '');
};
mkdirSync(OUT, { recursive: true });
let fail = 0;
for (const c of CASES) {
  const s = c.src ?? `${DIR}/${c.id}.typ`;
  if (!existsSync(s)) { fail++; console.error(`FAIL ${c.id}: fixture missing`); continue; }
  const src = readFileSync(s, 'utf8');
  const p = `${OUT}/${c.id}.pdf`;
  let text, again;
  try { text = compile(src, p); again = compile(src, `${OUT}/${c.id}.2.pdf`); }
  catch (e) { fail++; console.error(`FAIL ${c.id}: compile ${e?.message ?? e}`); continue; }
  const h = (t) => createHash('sha256').update(t).digest('hex');
  if (h(text) !== h(again)) { fail++; console.error(`FAIL ${c.id}: text differs between 2 compiles`); continue; }
  const pages = Number(/Pages:\s+(\d+)/.exec(sh('pdfinfo', [p]))[1]);
  const fonts = sh('pdffonts', [p]).split('\n').slice(2).filter(Boolean).map((l) => l.split(/\s+/)[0]);
  const bad = fonts.filter((n) => !FONT_ALLOW.some((r) => r.test(n)));
  if (bad.length) { fail++; console.error(`FAIL ${c.id}: font not allowed ${bad.join(',')}`); continue; }
  if (pages !== c.pages) { fail++; console.error(`FAIL ${c.id}: pages ${pages} != ${c.pages}`); continue; }
  if (c.pagesOnly) { console.log(`PASS ${c.id} (pages ${pages}, fonts ${fonts.length})`); continue; }
  const g = `${DIR}/${c.id}.golden.json`;
  if (update) { writeFileSync(g, JSON.stringify({ pages, text }, null, 1) + '\n'); console.log(`UPDATED ${c.id}`); continue; }
  if (!existsSync(g)) { fail++; console.error(`FAIL ${c.id}: golden missing (run --update once, review, commit)`); continue; }
  const want = JSON.parse(readFileSync(g, 'utf8'));
  if (want.pages !== pages || want.text !== text) { fail++; console.error(`FAIL ${c.id}: pages ${want.pages}->${pages}, text ${want.text === text ? 'same' : 'changed'}`); continue; }
  console.log(`PASS ${c.id}`);
}
process.exit(fail ? 1 : 0);
