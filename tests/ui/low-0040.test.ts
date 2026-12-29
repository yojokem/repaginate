import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

const css = readFileSync('src/ui/styles.css', 'utf8');
const app = readFileSync('src/ui/app.ts', 'utf8');

// 0040 LOW-540-1: var 정의를 라이트/다크 테마별로 따로 본다.
const defs = (block: string) => new Map([...block.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const lightRoot = defs(css.slice(0, css.indexOf('@media (prefers-color-scheme: dark)')));
const darkStart = css.indexOf('@media (prefers-color-scheme: dark)');
const darkRoot = defs(css.slice(darkStart, css.indexOf('* { box-sizing')));

/** var 체인을 따라가 최종 색값 토큰 이름들을 모은다. */
function baseTokens(name: string, seen = new Set<string>()): string[] {
  if (seen.has(name)) return [];
  seen.add(name);
  const v = lightRoot.get(name);
  if (v === undefined) return [name];
  const refs = [...v.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((m) => m[1]);
  return refs.length ? refs.flatMap((r) => baseTokens(r, seen)) : [name];
}

describe('0040 LOW-540-1 테마별 var 정의', () => {
  const block = css.slice(css.indexOf('/* 0037 편집 보조 툴바'), css.indexOf('.rp-preview {'));
  const used = [...new Set([...block.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((m) => m[1]))];
  it('라이트 :root에 모두 정의됨', () => {
    expect(used.length).toBeGreaterThan(0);
    for (const v of used) expect(lightRoot.has(v), v).toBe(true);
  });
  it('색값으로 끝나는 토큰은 다크 :root에도 다시 정의됨', () => {
    for (const v of used) {
      for (const t of baseTokens(v)) {
        expect(lightRoot.has(t), `${v} → ${t} (라이트)`).toBe(true);
        if (/^#|^rgb|^hsl/i.test(lightRoot.get(t) ?? '')) expect(darkRoot.has(t), `${v} → ${t} (다크)`).toBe(true);
      }
    }
  });
});

describe('0040 LOW-540-2 도움말 Tab 트랩', () => {
  it('document 단계에서 받고 숨김·비활성 요소를 뺀다', () => {
    expect(app).not.toMatch(/helpOverlay\.addEventListener\('keydown'/);
    expect(app).toMatch(/const onHelpTab = \(ev: KeyboardEvent\) => \{\s*if \(helpOverlay\.hidden \|\|[^)]*ev\.key !== 'Tab'\) return;/); // 0041 LOW-543-1 이름 있는 핸들러
    expect(app).toMatch(/document\.addEventListener\('keydown', onHelpTab\)/);
    expect(app).toMatch(/closest\('\[hidden\]'\)[\s\S]{0,80}\.disabled/);
  });
});

describe('0040 LOW-541-2 샘플 전환 시 meta 초기화', () => {
  it('샘플 버튼이 fileMeta를 비운다', () => {
    const btn = app.slice(app.indexOf('for (const s of SAMPLE_DOCS)'), app.indexOf('sampleGroup.appendChild(btn)'));
    expect(btn).toMatch(/fileMeta = undefined/);
    expect(app.indexOf('let fileMeta')).toBeLessThan(app.indexOf('for (const s of SAMPLE_DOCS)'));
  });
});
