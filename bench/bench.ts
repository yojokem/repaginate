// bench/bench.ts — Day 1 Gate A 예비 벤치 하네스 (#186 Step 3 실행기, 69-클로드B §4-2)
// Vite dev 서버에서 실행되고 결과를 콘솔 JSON 1줄로 출력한다: BENCH_RESULT {...}
//
// 실행: npm run bench            (= n=30, cases=G01,G05,G11)
//       npm run bench -- --cases G01,G02,...,G11  (11종 확장은 40분 예산 안에 끝날 때)
//
// 주의(69번 §4-1): 이 스크립트는 브라우저 WASM 수치만 다룬다. Node 하네스
// (@myriaddreamin/typst-ts-node-compiler) 수치는 Gate A 판정에 쓰지 않는다.
import { $typst } from '@myriaddreamin/typst.ts/dist/esm/contrib/snippet.mjs';

const N = Number(new URLSearchParams(location.search).get('n') ?? 30);
const CASES = (new URLSearchParams(location.search).get('cases') ?? 'G01,G05,G11').split(',');
const pct = (a: number[], p: number) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};

async function load(id: string) {
  return (await fetch(`/tests/golden/${id}.typ`)).text();
}

const out: any[] = [];
for (const id of CASES) {
  const src = await load(id);
  let t = performance.now();
  await $typst.pdf({ mainContent: src });
  const cold = performance.now() - t;

  const inc: number[] = [];
  for (let i = 0; i < N; i++) {
    // 한 글자씩 덧붙이는 편집을 흉내
    const s = src + `\n// edit ${i}`;
    t = performance.now();
    await $typst.pdf({ mainContent: s });
    inc.push(performance.now() - t);
  }

  const mem = (performance as any).memory?.usedJSHeapSize;
  out.push({
    id,
    cold_ms: +cold.toFixed(1),
    inc_p50_ms: +pct(inc, 50).toFixed(1),
    inc_p95_ms: +pct(inc, 95).toFixed(1),
    js_heap_mb: mem ? +(mem / 1048576).toFixed(1) : null,
    pass_p50: pct(inc, 50) <= 300,
  });
}

// 판정 기록 항목: cold_ms, inc_p50(≤300 PASS), inc_p95(참고치 ≤600), js_heap_mb
// iOS(iPhone)는 performance.memory가 없으므로 실기기 탭 재로드 여부로 따로 기록한다.
console.log(
  'BENCH_RESULT ' +
    JSON.stringify({ ua: navigator.userAgent.slice(0, 60), n: N, out })
);
