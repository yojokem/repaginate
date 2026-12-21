// Gate A G1 (CSP strict) 빌드 후 패치 — typst.ts 0.7.0 의 wasm-bindgen shim 과 loadFonts 가
// 런타임에 new Function() 을 호출해 script-src 'self' 'wasm-unsafe-eval' (unsafe-eval 없음) CSP 에서
// EvalError 로 조판이 실패한다. 해당 호출만 정적 동등 함수로 치환해 CSP 를 완화하지 않고 통과시킨다.
// (typst.ts 0.7.0 에서 wasm-bindgen js_sys::Function::new_no_args 가 만드는 본문은 상수 5종뿐)
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ASSETS_DIR = 'dist/assets';
const HELPER_MARK = 'function __rpCspFnNoArgs(body)';
const NODE_IMPORT_CALL = 'new Function("m","return import(m)")';
const NODE_IMPORT_STUB = '((m)=>{throw new Error("CSP_BLOCKED_DYNAMIC_FUNCTION")})';

const HELPER = `/* CSP strict patch (scripts/patch-typst-csp.mjs) — typst.ts 0.7.0 new Function 우회 */
const __rpCspNoArgs = {
  "return 0": () => 0,
  "return true": () => true,
  "throw new Error('Dummy AccessModel, please initialize compiler with withAccessModel()')": () => { throw new Error("Dummy AccessModel, please initialize compiler with withAccessModel()"); },
  "throw new Error('Dummy Registry, please initialize compiler with withPackageRegistry()')": () => { throw new Error("Dummy Registry, please initialize compiler with withPackageRegistry()"); },
};
function __rpCspFnNoArgs(body) {
  if (Object.prototype.hasOwnProperty.call(__rpCspNoArgs, body)) return __rpCspNoArgs[body];
  throw new Error("CSP_BLOCKED_DYNAMIC_FUNCTION");
}
function __rpCspFnWithArgs(arg, body) {
  if (arg === "path" && body === "return path") return (path) => path;
  throw new Error("CSP_BLOCKED_DYNAMIC_FUNCTION");
}
`;

const files = readdirSync(ASSETS_DIR).filter((f) => f.endsWith('.js'));
let noArgs = 0;
let withArgs = 0;
let nodeImport = 0;
let patchedFiles = 0;

for (const name of files) {
  const file = join(ASSETS_DIR, name);
  let code = readFileSync(file, 'utf8');
  const before = code;

  if (code.includes('__wbg_new_') && !code.includes(HELPER_MARK)) {
    code = code.replace(
      /new Function\(([A-Za-z_$][\w$]*\([^()]*\)),\s*([A-Za-z_$][\w$]*\([^()]*\))\)/g,
      (_m, arg, body) => {
        withArgs += 1;
        return `__rpCspFnWithArgs(${arg}, ${body})`;
      },
    );
    code = code.replace(/new Function\(([A-Za-z_$][\w$]*\([^()]*\))\)/g, (_m, body) => {
      noArgs += 1;
      return `__rpCspFnNoArgs(${body})`;
    });
    // 치환된 사이트가 있는 파일에만 헬퍼를 주입한다.
    if (code.includes('__rpCspFnNoArgs(') || code.includes('__rpCspFnWithArgs(')) code = HELPER + code;
  }

  const nodeCount = code.split(NODE_IMPORT_CALL).length - 1;
  if (nodeCount > 0) {
    code = code.split(NODE_IMPORT_CALL).join(NODE_IMPORT_STUB);
    nodeImport += nodeCount;
  }

  if (code !== before) {
    writeFileSync(file, code);
    patchedFiles += 1;
  }
}

const alreadyPatched = files.some((f) => readFileSync(join(ASSETS_DIR, f), 'utf8').includes(HELPER_MARK));
const remaining = files.filter((f) => /\bnew\s+Function\s*\(/.test(readFileSync(join(ASSETS_DIR, f), 'utf8')));

if (noArgs === 0 && withArgs === 0 && nodeImport === 0) {
  if (alreadyPatched && remaining.length === 0) {
    console.log('[PASS] CSP strict patch already applied — new Function 0건.');
    process.exit(0);
  }
  console.error('[FAIL] typst.ts CSP 패치 대상(new Function)을 찾지 못했습니다. typst.ts 버전/번들 변경 여부를 확인하세요.');
  process.exit(1);
}

if (remaining.length > 0) {
  console.error(`[FAIL] CSP 패치 후에도 new Function 잔존: ${remaining.join(', ')}`);
  process.exit(1);
}

if (noArgs < 2 || withArgs < 1 || nodeImport < 3) {
  console.error(
    `[FAIL] CSP 패치 치환 수가 기대치 미만입니다: noArgs=${noArgs}(>=2) withArgs=${withArgs}(>=1) nodeImport=${nodeImport}(>=3)`,
  );
  process.exit(1);
}

console.log(
  `[PASS] CSP strict patch: ${patchedFiles} files · noArgs=${noArgs} withArgs=${withArgs} nodeImport=${nodeImport} · new Function 0건`,
);
