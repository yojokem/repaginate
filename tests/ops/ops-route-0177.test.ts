import { readFileSync, readdirSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { resolveInitialAppView } from '../../src/ui/landing';
import { OPS_COPY, proStatusText } from '../../src/ops/ops-page';

const read = (p: string) => readFileSync(p, 'utf8');
const opsSources = readdirSync('src/ops').filter((f) => f.endsWith('.ts')).map((f) => read(`src/ops/${f}`));

describe('0177 /ops 라우트·잠금·노출 0 (1215 §4)', () => {
  it('1. /ops와 /ops/ 는 ops 화면, 다른 경로는 기존 그대로', () => {
    expect(resolveInitialAppView('/ops', '')).toEqual({ view: 'ops', replaceUrl: null });
    expect(resolveInitialAppView('/ops/', '')).toEqual({ view: 'ops', replaceUrl: null });
    expect(resolveInitialAppView('/', '').view).toBe('landing');
    expect(resolveInitialAppView('/app', '').view).toBe('app');
  });

  it('2. main.ts는 /ops를 지연 로드한다(랜딩·편집기 번들 불변)', () => {
    const main = read('src/main.ts');
    expect(main).toContain("await import('./ops/index')");
    expect(main).not.toMatch(/^import .*ops/m);
  });

  it('3. 색인 차단: robots.txt Disallow /ops · _headers /ops noindex + no-store', () => {
    expect(read('public/robots.txt')).toMatch(/^Disallow: \/ops$/m);
    expect(read('public/_headers')).toMatch(/^\/ops\n\s+X-Robots-Tag: noindex, nofollow\n\s+Cache-Control: no-store$/m);
  });

  it('4. 랜딩·편집기·사이트맵 어디에도 /ops 링크 없음', () => {
    for (const p of ['src/ui/landing.ts', 'src/ui/app.ts', 'public/sitemap.xml', 'index.html']) {
      expect(read(p)).not.toMatch(/href\s*=\s*["'`]\/ops|\.href\s*=\s*["'`]\/ops|repaginate\.app\/ops/);
    }
    expect(read('src/ui/app.ts')).not.toContain('/ops');
  });

  it('5. /ops 소스: innerHTML·저장소·쿠키·외부 주소 0 · fetch는 같은 출처 /ops/summary 1곳', () => {
    const all = opsSources.join('\n');
    expect(all).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
    expect(all).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|sendBeacon|WebSocket/);
    expect(all).not.toMatch(/https?:\/\//);
    expect(all.match(/fetch\(/g) ?? []).toHaveLength(1);
    expect(all).toContain("OPS_SUMMARY_PATH = '/ops/summary'");
  });

  it('6. Pro 판매 상태 표시(1217): 꺼짐/켜짐 문구 · 이 화면에 스위치 없음', () => {
    expect(proStatusText(false)).toBe(OPS_COPY.proOff);
    expect(proStatusText(true)).toBe(OPS_COPY.proOn);
    expect(opsSources.join('\n')).not.toMatch(/ENABLE_PRO_UI\s*=(?!=)/);
  });

  it('7. 화면 문구에 가입·결제 실행·외부 발신 기능 없음', () => {
    const copy = JSON.stringify(OPS_COPY);
    expect(copy).not.toMatch(/가입하기|결제하기|보내기|발송/);
  });
});
