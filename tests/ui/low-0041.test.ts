import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

const css = readFileSync('src/ui/styles.css', 'utf8');
const app = readFileSync('src/ui/app.ts', 'utf8');

// 0041 LOW-543-2: 다크 정의는 다크 미디어 쿼리 안의 :root { } 블록에서만 모은다.
function darkRootDefs(src: string): Map<string, string> {
  const out = new Map<string, string>();
  let i = 0;
  while ((i = src.indexOf('@media (prefers-color-scheme: dark)', i)) !== -1) {
    const open = src.indexOf('{', i);
    let depth = 1;
    let j = open + 1;
    for (; j < src.length && depth > 0; j++) depth += src[j] === '{' ? 1 : src[j] === '}' ? -1 : 0;
    const media = src.slice(open + 1, j - 1);
    for (const m of media.matchAll(/(^|[\s}]):root\s*\{([^}]*)\}/g)) {
      for (const d of m[2].matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)) out.set(d[1], d[2].trim());
    }
    i = j;
  }
  return out;
}
const lightRoot = new Map(
  [...css.slice(0, css.indexOf('@media (prefers-color-scheme: dark)')).matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]),
);
const darkRoot = darkRootDefs(css);
/** 0043 LOW-546-2: 수동 테마 :root[data-theme="light|dark"] { } 블록도 같은 방식으로 모은다. */
function manualRootDefs(src: string, theme: 'light' | 'dark'): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of src.matchAll(new RegExp(`:root\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`, 'g'))) {
    for (const d of m[1].matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)) out.set(d[1], d[2].trim());
  }
  return out;
}
/** 색값 판정: hex·rgb/hsl·oklch/oklab/lab/lch/hwb·color()/color-mix()·이름 색. var()·숫자·길이는 제외. */
const isColorValue = (v: string) =>
  /^#|^(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\(/i.test(v) || (/^[a-z]+$/i.test(v) && !/^(inherit|initial|unset|revert|none|auto|normal)$/i.test(v));

describe('0041 LOW-543-2 다크 :root 한정 수집 · 색값 판정 확장', () => {
  it('다크 :root 블록에서 토큰을 모은다', () => {
    expect(darkRoot.size).toBeGreaterThan(0);
    expect(darkRoot.get('--paper')).toBe('#111113');
  });
  it(':root가 아닌 선택자의 토큰은 다크 정의로 치지 않는다', () => {
    const fake = '@media (prefers-color-scheme: dark) { :root { --a: #000; } .x { --b: #fff; } }';
    const m = darkRootDefs(fake);
    expect(m.has('--a')).toBe(true);
    expect(m.has('--b')).toBe(false);
  });
  it('oklch·color-mix·이름 색도 색값으로 본다', () => {
    for (const v of ['#fff', 'rgb(0 0 0)', 'oklch(0.7 0.1 40)', 'color-mix(in srgb, red, blue)', 'white']) expect(isColorValue(v), v).toBe(true);
    for (const v of ['var(--ink)', '1px', '0.5', 'inherit']) expect(isColorValue(v), v).toBe(false);
  });
  it('라이트 :root의 색값 토큰은 다크 :root에 모두 재정의됨', () => {
    const toolbar = css.slice(css.indexOf('/* 0037 편집 보조 툴바'), css.indexOf('.rp-preview {'));
    for (const [k, v] of lightRoot) {
      if (isColorValue(v) && toolbar.includes(`var(${k})`)) expect(darkRoot.has(k), k).toBe(true);
    }
  });
});

describe('0043 LOW-546-2·546-3 data-theme 블록 인식', () => {
  const manualDark = manualRootDefs(css, 'dark');
  const manualLight = manualRootDefs(css, 'light');
  it('수동 블록을 찾는다(미디어 :root 수집과 섞이지 않음)', () => {
    expect(manualDark.get('--paper')).toBe('#111113');
    expect(manualLight.get('--paper')).toBe('#FAFAFA');
    expect(darkRoot.get('--paper')).toBe('#111113');
  });
  it('LOW-546-3: 라이트 :root 색값 토큰은 수동 라이트·다크 블록에도 모두 재정의됨', () => {
    for (const [k, v] of lightRoot) {
      if (!isColorValue(v)) continue;
      expect(manualLight.has(k), `light ${k}`).toBe(true);
      expect(manualDark.has(k), `dark ${k}`).toBe(true);
    }
  });
  it('선택자 가짜 일치 방지: data-theme 아닌 속성 :root는 수집 안 함', () => {
    expect(manualRootDefs(':root[data-x="dark"] { --a: #000; }', 'dark').size).toBe(0);
  });
});

describe('0041 LOW-543-1 도움말 Tab 리스너 해제', () => {
  it('mount 해제 함수가 onHelpTab을 떼고 오버레이를 닫는다', () => {
    const ret = app.slice(app.lastIndexOf('return () => {'));
    expect(ret).toMatch(/document\.removeEventListener\('keydown', onHelpTab\)/);
    expect(ret).toMatch(/helpOverlay\.hidden = true/);
    expect(app).toMatch(/!helpOverlay\.isConnected/);
  });
});

describe('0041 LOW-543-3 CSS로 숨긴 요소 제외', () => {
  it('display:none·visibility:hidden 검사가 순환 목록 필터에 있다', () => {
    // 0047: helpShown 본체는 src/ui/dom-edit.ts(isShownWithin)로 이동
    const dom = readFileSync('src/ui/dom-edit.ts', 'utf8');
    expect(dom).toMatch(/cs\.display === 'none'/);
    expect(dom).toMatch(/cs\.visibility === 'hidden'/);
    expect(app).toMatch(/\.disabled && helpShown\(el\)/);
  });
});
