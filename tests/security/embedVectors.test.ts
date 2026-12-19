// R&D-P1 완성안 검증 테스트 (제안 경로: tests/security/embedVectors.test.ts)
// - embed-vectors.json 1.0의 구조·필수 벡터 존재·TBD 0건
// - normalization 벡터를 실제 src/normalizePaste.ts로 왕복 검증
// - golden 항목과 tests/golden/G01~G11.typ·manifest.json의 정합
import { describe, it, expect } from 'vitest';
// A5(83-피클) 반영: devDependencies에 @types/node(^22)를 추가하면 @ts-ignore 없이 node: 모듈이 해석된다.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { normalizePaste } from '../../src/normalizePaste';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const V = JSON.parse(readFileSync(join(here, 'embed-vectors.json'), 'utf8'));

const BIDI = /[\u202A-\u202E\u2066-\u2069]/g;

describe('embed-vectors.json 1.0 구조', () => {
  it('schema·version을 고지하고 TBD가 0건이다', () => {
    expect(V.schema).toBe('repaginate-embed-vectors/v1');
    expect(V.version).toBe('1.0');
    expect(JSON.stringify(V)).not.toContain('TBD');
  });

  it('각 섹션 개수: xss 10 · gate_b 5 · gate_b_boundary 2 · c3 10 · normalization 13 · golden 11', () => {
    expect(V.xss_csp).toHaveLength(10);
    expect(V.code_embed_gate_b).toHaveLength(5);
    expect(V.code_embed_gate_b_boundary).toHaveLength(2);
    expect(V.c3_v2_attack_cases).toHaveLength(10);
    expect(V.normalization.vectors).toHaveLength(13);
    expect(V.golden).toHaveLength(11);
  });

  it('id가 연속이다: X01~X10 · E1~E5 · V01~V10 · G01~G11', () => {
    expect(V.xss_csp.map((x: any) => x.id)).toEqual(
      Array.from({ length: 10 }, (_, i) => `X${String(i + 1).padStart(2, '0')}`)
    );
    expect(V.code_embed_gate_b.map((x: any) => x.id)).toEqual(['E1', 'E2', 'E3', 'E4', 'E5']);
    expect(V.c3_v2_attack_cases.map((x: any) => x.id)).toEqual(
      Array.from({ length: 10 }, (_, i) => `V${String(i + 1).padStart(2, '0')}`)
    );
    expect(V.golden.map((x: any) => x.id)).toEqual(
      Array.from({ length: 11 }, (_, i) => `G${String(i + 1).padStart(2, '0')}`)
    );
  });

  it('X01~X10: input과 expect, pass_check가 모두 실제 값이다', () => {
    for (const x of V.xss_csp) {
      expect(typeof x.class).toBe('string');
      expect(typeof x.pass_check).toBe('string');
      expect(x.pass_check.length).toBeGreaterThan(10);
      if (x.id === 'X10') {
        expect(typeof x.input_text).toBe('string');
        expect(x.input_text).toContain('#import');
        expect(x.expect.compile_error_safe).toBe(true);
        expect(x.expect.file_read).toBe(0);
      } else {
        expect(typeof x.input_html).toBe('string');
        expect(x.input_html.length).toBeGreaterThan(10);
        expect(x.expect.script_exec).toBe(0);
        expect(x.expect.network_req).toBe(0);
      }
    }
  });

  it('E1~E5: #204 Gate B 페이로드·합격 기준이 있다', () => {
    const byId = Object.fromEntries(V.code_embed_gate_b.map((e: any) => [e.id, e]));
    expect(byId.E1.payload).toContain('while(true)');
    expect(byId.E1.expect.iframeRemovedWithinMs).toBe(1500);
    expect(byId.E2.payload).toContain('parent.document');
    expect(byId.E2.expect.parentAccess).toBe(0);
    expect(byId.E3.expect.externalRequests).toBe(0);
    expect(byId.E4.expect.heightMax).toBe(2000);
    expect(byId.E5.payload).toMatch(BIDI);
    expect(byId.E5.expect.typstExec).toBe(0);
    expect(byId.E5.expect.bidiChars).toBe(0);
    for (const e of V.code_embed_gate_b) expect(e.pass_check.length).toBeGreaterThan(10);
  });

  it('C1 경계 벡터 B01·B02: block_bytes 65,536 B 통과 / 65,537 B 차단', () => {
    const limit = V.code_embed_protocol.limits.block_bytes;
    expect(limit).toBe(65536);
    const [pass, block] = V.code_embed_gate_b_boundary;
    expect([pass.id, block.id]).toEqual(['B01', 'B02']);
    expect(pass.limit_bytes).toBe(limit);
    expect(block.limit_bytes).toBe(limit);
    expect(pass.payload_bytes).toBe(limit);
    expect(block.payload_bytes).toBe(limit + 1);
    expect(pass.expect.accepted).toBe(true);
    expect(pass.expect.rejected).toBe(0);
    expect(block.expect.accepted).toBe(false);
    expect(block.expect.rejected).toBe(1);
    expect(block.expect.iframesMounted).toBe(0);
    for (const v of V.code_embed_gate_b_boundary) {
      expect(v.limit_field).toBe('code_embed_protocol.limits.block_bytes');
      expect(new TextEncoder().encode('a'.repeat(v.payload_bytes)).length).toBe(v.payload_bytes);
      expect(v.payload_rule).toContain(String(v.payload_bytes));
      expect(v.pass_check.length).toBeGreaterThan(10);
    }
  });

  it('postMessage 프로토콜: 허용 타입 3종과 부모 수신 검증 3조건', () => {
    const p = V.code_embed_protocol;
    expect(p.sandbox_origin).toBe('https://repaginate-sandbox.pages.dev');
    expect(p.allowed_messages.map((m: any) => m.type)).toEqual(['init_ok', 'ping/pong', 'resize']);
    expect(p.parent_handler_checks).toHaveLength(3);
    expect(p.limits).toEqual({ concurrent_runs: 1, blocks_per_document: 20, block_bytes: 65536 });
  });

  it('V04는 JSON.parse와 __proto__ 사전 확인을 포함하고, V07은 eTLD+1 사전 확인을 포함한다', () => {
    const v04 = V.c3_v2_attack_cases.find((v: any) => v.id === 'V04');
    expect(v04.send.join('\n')).toContain('JSON.parse');
    expect(v04.send.join('\n')).toContain('__proto__');
    expect(v04.precondition).toContain('Object.keys');
    const v07 = V.c3_v2_attack_cases.find((v: any) => v.id === 'V07');
    expect(v07.precondition).toContain('eTLD+1');
  });
});

describe('normalization 벡터 = normalizePaste.ts 실동작', () => {
  const vectors = V.normalization.vectors as Array<{
    id: string;
    rule: string;
    input: string;
    expected: string;
    idempotent?: boolean;
  }>;

  it.each(vectors.map((v) => [v.id, v.rule, v.input, v.expected, !!v.idempotent]))(
    '%s %s → 기대값 일치',
    (_id, _rule, input, expected, idempotent) => {
      const got = normalizePaste(input as string);
      expect(got).toBe(expected);
      if (idempotent) expect(normalizePaste(got)).toBe(got);
    }
  );

  it('N01 입력은 실제로 NFD이고 N06은 호환 한자 U+F95C를 보존한다', () => {
    const n01 = vectors.find((v) => v.id === 'N01')!;
    expect(n01.input).toBe(n01.input.normalize('NFD'));
    expect(n01.input).not.toBe(n01.input.normalize('NFC'));
    const n06 = vectors.find((v) => v.id === 'N06')!;
    expect(n06.expected).toContain('\uF95C');
    expect(n06.expected).not.toContain('\u6A02');
  });

  it('모든 벡터에서 U+2500은 결과에 남지 않는다', () => {
    for (const v of vectors) expect(normalizePaste(v.input)).not.toContain('\u2500');
  });
});

describe('golden G01~G11 파일·manifest 정합', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'tests/golden/manifest.json'), 'utf8'));

  it('G01~G11.typ이 모두 존재하고 비어 있지 않다', () => {
    for (const g of V.golden) {
      const p = join(root, g.source);
      expect(existsSync(p), `${g.id} ${p}`).toBe(true);
      expect(readFileSync(p, 'utf8').length).toBeGreaterThan(300);
    }
  });

  it('manifest와 embed-vectors의 golden 항목이 같은 id·preset·경로를 공유한다', () => {
    expect(manifest.golden).toHaveLength(11);
    expect(manifest.rubric_version).toBe('v2.1');
    for (const g of V.golden) {
      const m = manifest.golden.find((x: any) => x.id === g.id);
      expect(m, g.id).toBeTruthy();
      expect(m.preset).toBe(g.preset);
      expect(m.typst_file).toBe(g.source);
      expect(m.input_spec).toBe(g.input_spec);
      expect(m.measured.checks_pass).toBe(true);
    }
    const presets = new Set(V.golden.map((g: any) => g.preset));
    expect([...presets].sort()).toEqual(['2col', 'outline', 'report']);
  });

  it('C3: G11 input_spec에 루브릭 v2.1과 사유 1줄이 명기돼 있다', () => {
    const g11 = V.golden.find((g: any) => g.id === 'G11')!;
    const m11 = manifest.golden.find((g: any) => g.id === 'G11')!;
    for (const spec of [g11.input_spec, m11.input_spec]) {
      expect(spec).toContain('v2.1');
      expect(spec).toContain('10쪽');
      expect(spec).toContain('27,276');
      expect(spec.includes('\n')).toBe(false);
    }
    expect(m11.note).toContain('v2.1');
  });

  it('허용 5종·금지 5종 목록이 있다', () => {
    expect(manifest.allowed_diff_5).toHaveLength(5);
    expect(manifest.forbidden_5).toHaveLength(5);
    expect(manifest.verdict_procedure).toHaveLength(3);
  });

  it('C4: manifest의 preset_audit이 11/11 일치로 기록돼 있다', () => {
    expect(manifest.preset_audit.result).toBe('11/11 일치');
    expect(manifest.preset_audit.source).toContain('#229');
    expect(manifest.preset_audit.source).toContain('#261');
  });
});

describe('C4: G01~G11 프리앰블 = #229·#261 프리셋 파라미터', () => {
  // 17-2 #229 표 + #261 TYPST_PRESETS(COMMON_PREAMBLE) 기준.
  const PRESET = {
    '2col': {
      margin: '(top: 14mm, bottom: 14mm, x: 12mm)',
      columns: 2,
      gutter: true,
      size: '9pt',
      leading: '0.65em',
      justify: 'false',
    },
    outline: {
      margin: '(top: 16mm, bottom: 16mm, x: 16mm)',
      columns: 1,
      gutter: false,
      size: '10pt',
      leading: '0.72em',
      justify: 'false',
    },
    report: {
      margin: '(top: 22mm, bottom: 22mm, x: 20mm)',
      columns: 1,
      gutter: false,
      size: '10.5pt',
      leading: '0.8em',
      justify: 'true',
    },
  } as const;

  const cases: Array<[string, string]> = V.golden.map((g: any) => [g.id, g.preset] as [string, string]);
  it.each(cases)(
    '%s (%s) 프리앰블 파라미터가 일치한다',
    (id, preset) => {
      const src = readFileSync(join(root, 'tests/golden', `${id}.typ`), 'utf8');
      const p = PRESET[preset as keyof typeof PRESET];
      const pageCols = p.columns === 2 ? ', columns: 2' : '';
      expect(src).toContain(`#set page(paper: "a4", margin: ${p.margin}${pageCols}, numbering: "1 / 1")`);
      if (p.gutter) expect(src).toContain('#set columns(gutter: 7mm)');
      else expect(src).not.toContain('#set columns(');
      expect(src).toContain(
        `#set text(lang: "ko", region: "KR", font: "RepaginateSansKR", size: ${p.size}, cjk-latin-spacing: auto, number-width: "tabular")`
      );
      expect(src).toContain(`#set par(leading: ${p.leading}, justify: ${p.justify})`);
      expect(src).toContain('#show heading: set block(sticky: true)');
      expect(src).toContain(`#set document(title: "Repaginate ${id} — `);
      expect(src).toContain('author: (), date: none)');
    }
  );
});
