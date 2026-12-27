import { deflateRawSync } from 'node:zlib';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { ERROR_CATALOG } from '../../src/lib/errors';
import {
  DOC_IMPORT_LIMITS,
  PPTX_SAFE_DEFAULTS,
  parseLocalOfficeDocument,
  parseLocalOfficeDocumentInWorker,
} from '../../src/lib/doc-import';

const enc = new TextEncoder();

interface TestZipFileSpec {
  name: string;
  content: string | Uint8Array;
  method?: 0 | 8;
  gpFlag?: number;
  /** 스푸핑 폭탄 테스트용: 중앙 디렉터리/로컬 헤더의 선언 비압축 크기 강제 덮어쓰기 */
  spoofUncompressedSize?: number;
}

/** 외부 의존성 0건으로 로컬 메모리에서 테스트용 ZIP 아카이브를 생성하는 헬퍼 (S-13) */
function buildTestZip(files: TestZipFileSpec[]): Uint8Array {
  const localChunks: Uint8Array[] = [];
  const cdChunks: Uint8Array[] = [];
  let localOffset = 0;

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const raw = typeof f.content === 'string' ? enc.encode(f.content) : f.content;
    const method = f.method ?? 8;
    const gpFlag = f.gpFlag ?? 0x0800; // UTF-8 filename flag
    const payload = method === 8 ? new Uint8Array(deflateRawSync(raw)) : raw;
    const declaredUncompressed = f.spoofUncompressedSize ?? raw.byteLength;

    const lfh = new Uint8Array(30 + nameBytes.byteLength);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, gpFlag, true);
    lv.setUint16(8, method, true);
    lv.setUint32(14, 0, true); // crc32 (로컬 파서는 크기·구조·UTF-8/XML 정합으로 검증)
    lv.setUint32(18, payload.byteLength, true);
    lv.setUint32(22, declaredUncompressed, true);
    lv.setUint16(26, nameBytes.byteLength, true);
    lv.setUint16(28, 0, true);
    lfh.set(nameBytes, 30);

    localChunks.push(lfh, payload);

    const cdh = new Uint8Array(46 + nameBytes.byteLength);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, gpFlag, true);
    cv.setUint16(10, method, true);
    cv.setUint32(16, 0, true);
    cv.setUint32(20, payload.byteLength, true);
    cv.setUint32(24, declaredUncompressed, true);
    cv.setUint16(28, nameBytes.byteLength, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint32(42, localOffset, true);
    cdh.set(nameBytes, 46);
    cdChunks.push(cdh);

    localOffset += lfh.byteLength + payload.byteLength;
  }

  const cdSize = cdChunks.reduce((acc, c) => acc + c.byteLength, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, localOffset, true);

  const totalLen = localOffset + cdSize + 22;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of [...localChunks, ...cdChunks, eocd]) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  return out;
}

function buildFakeHwp5Ole(propertiesMask: number): Uint8Array {
  const buf = new Uint8Array(1024);
  buf.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);
  buf.set(enc.encode('HWP Document File'), 512);
  const view = new DataView(buf.buffer);
  view.setUint32(512 + 32, 0x05000300, true);
  view.setUint32(512 + 36, propertiesMask, true);
  return buf;
}

describe('AC-1 — .hwpx / .pptx 브라우저 로컬 파서 PoC 정상 추출 & S-1/S-7/S-8 계약', () => {
  it('1. 한국어 .hwpx (문단 · 병합 표 colSpan · 각주 · Typst 특수문자 주입 방어 · SVG 제외)를 로컬 추출한다', async () => {
    const hwpxBytes = buildTestZip([
      { name: 'mimetype', content: 'application/hwp+zip', method: 0 },
      {
        name: 'Contents/section0.xml',
        content: `<?xml version="1.0" encoding="UTF-8"?>
          <hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph">
            <hp:p><hp:run><hp:t>2027년 사업 계획 보고서 #eval("1+1")</hp:t><hp:footNote><hp:p><hp:run><hp:t>출처: 내부 실측 로그</hp:t></hp:run></hp:p></hp:footNote></hp:run></hp:p>
            <hp:p>
              <hp:run>
                <hp:tbl colCnt="3">
                  <hp:tr>
                    <hp:tc><hp:cellAddr rowAddr="0" colAddr="0"/><hp:cellSpan rowSpan="1" colSpan="2"/><hp:p><hp:run><hp:t>병합 헤더</hp:t></hp:run></hp:p></hp:tc>
                    <hp:tc><hp:cellAddr rowAddr="0" colAddr="2"/><hp:cellSpan rowSpan="1" colSpan="1"/><hp:p><hp:run><hp:t>비고</hp:t></hp:run></hp:p></hp:tc>
                  </hp:tr>
                  <hp:tr>
                    <hp:tc><hp:cellAddr rowAddr="1" colAddr="0"/><hp:cellSpan rowSpan="1" colSpan="1"/><hp:p><hp:run><hp:t>항목 A</hp:t></hp:run></hp:p></hp:tc>
                    <hp:tc><hp:cellAddr rowAddr="1" colAddr="1"/><hp:cellSpan rowSpan="1" colSpan="1"/><hp:p><hp:run><hp:t>항목 B</hp:t></hp:run></hp:p></hp:tc>
                    <hp:tc><hp:cellAddr rowAddr="1" colAddr="2"/><hp:cellSpan rowSpan="1" colSpan="1"/><hp:p><hp:run><hp:t>정상</hp:t></hp:run></hp:p></hp:tc>
                  </hp:tr>
                </hp:tbl>
              </hp:run>
            </hp:p>
          </hs:sec>`,
      },
      { name: 'BinData/vector.svg', content: '<svg onload="alert(1)"/>', method: 0 },
    ]);

    const res = await parseLocalOfficeDocument(hwpxBytes, '민감파일명-절대노출금지.hwpx');
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.format).toBe('hwpx');
    expect(res.sectionCount).toBe(1);
    expect(res.markdown).toContain('2027년 사업 계획 보고서 #eval("1+1")[각주 1]');
    expect(res.markdown).toContain('| 병합 헤더 |  | 비고 |');
    expect(res.markdown).toContain('| 항목 A | 항목 B | 정상 |');
    expect(res.markdown).toContain('- [각주 1] 출처: 내부 실측 로그');
    expect(res.markdown).not.toContain('onload');
    // S-7: Typst 코드 주입(#eval)이 \#eval로 이스케이프되었는지 확인
    expect(res.typst).toContain('\\#eval');
    // S-1: 계측 메타데이터에 파일명·원문이 절대 포함되지 않음
    expect(JSON.stringify(res.metrics)).not.toContain('민감파일명');
    expect(res.metrics.ext).toBe('hwpx');
  });

  it('2. 한국어 .pptx (슬라이드 제목 · 계층 불릿 · gridSpan 병합 표) 및 pptx-browser 안전 어댑터(외부 폰트 OFF)가 동작한다', async () => {
    const pptxBytes = buildTestZip([
      {
        name: '[Content_Types].xml',
        content: `<?xml version="1.0" encoding="UTF-8"?>
          <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
            <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
            <Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
          </Types>`,
      },
      {
        name: 'ppt/slides/slide1.xml',
        content: `<?xml version="1.0" encoding="UTF-8"?>
          <p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
            <p:cSld>
              <p:spTree>
                <p:sp>
                  <p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
                  <p:txBody><a:p><a:r><a:t>제품 아키텍처 개요</a:t></a:r></a:p></p:txBody>
                </p:sp>
                <p:sp>
                  <p:nvSpPr><p:nvPr/></p:nvSpPr>
                  <p:txBody>
                    <a:p><a:pPr lvl="0"/><a:r><a:t>브라우저 로컬 조판</a:t></a:r></a:p>
                    <a:p><a:pPr lvl="1"/><a:r><a:t>서버 원문 전송 0</a:t></a:r></a:p>
                  </p:txBody>
                </p:sp>
                <p:graphicFrame>
                  <a:graphic><a:graphicData>
                    <a:tbl>
                      <a:tr>
                        <a:tc gridSpan="2"><a:txBody><a:p><a:r><a:t>통합 지표</a:t></a:r></a:p></a:txBody></a:tc>
                        <a:tc hMerge="1"><a:txBody><a:p/></a:txBody></a:tc>
                      </a:tr>
                      <a:tr>
                        <a:tc><a:txBody><a:p><a:r><a:t>속도</a:t></a:r></a:p></a:txBody></a:tc>
                        <a:tc><a:txBody><a:p><a:r><a:t>안정성</a:t></a:r></a:p></a:txBody></a:tc>
                      </a:tr>
                    </a:tbl>
                  </a:graphicData></a:graphic>
                </p:graphicFrame>
              </p:spTree>
            </p:cSld>
          </p:sld>`,
      },
    ]);

    const res = await parseLocalOfficeDocument(pptxBytes, 'deck.pptx');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.format).toBe('pptx');
    expect(res.markdown).toContain('## 슬라이드 1: 제품 아키텍처 개요');
    expect(res.markdown).toContain('- 브라우저 로컬 조판');
    expect(res.markdown).toContain('  - 서버 원문 전송 0');
    expect(res.markdown).toContain('| 통합 지표 |  |');
    expect(res.markdown).toContain('| 속도 | 안정성 |');

    // pptx-browser 어댑터 연동 시 PPTX_SAFE_DEFAULTS(외부 폰트 잠금)가 불변으로 전달되는지 검증
    let receivedConfig: unknown = null;
    const viaAdapter = await parseLocalOfficeDocument(pptxBytes, 'deck.pptx', {
      pptxAdapter: {
        name: 'pptx-browser',
        license: 'MIT',
        parsePptxParts: (_parts, safeCfg) => {
          receivedConfig = safeCfg;
          return '# 어댑터 통과';
        },
      },
    });
    expect(viaAdapter.ok).toBe(true);
    expect(receivedConfig).toEqual(PPTX_SAFE_DEFAULTS);
    expect(Object.isFrozen(PPTX_SAFE_DEFAULTS)).toBe(true);
  });

  it('3. [S-1 · S-7] doc-import 모듈 전체에서 fetch/XHR/sendBeacon/innerHTML/unsafe eval 사용이 0건이다', () => {
    const dir = new URL('../../src/lib/doc-import', import.meta.url).pathname;
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((n) => {
        const p = join(d, n);
        return statSync(p).isDirectory() ? walk(p) : [p];
      });
    for (const file of walk(dir)) {
      const code = readFileSync(file, 'utf8');
      expect(code).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|sendBeacon\s*\(|\.innerHTML\b|\beval\s*\(|new\s+Function\b/);
    }
  });
});

describe('AC-1 — 187-클로드B S-13 보안 회귀 픽스처 7종 → 전부 S-11 에러로 안전 종료', () => {
  function assertSafeS11Error(res: Awaited<ReturnType<typeof parseLocalOfficeDocument>>, expectedCode?: string) {
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.errorCode in ERROR_CATALOG).toBe(true);
    if (expectedCode) {
      expect(res.errorCode).toBe(expectedCode);
    }
    expect(res.safeMessage).toBe(ERROR_CATALOG[res.errorCode].ko.title);
    expect(res.safeMessage).not.toMatch(/Error:|at\s+\w|\/home\/|section0\.xml|slide1\.xml/);
  }

  it('픽스처 1 [S-2 Zip-bomb]: 고압축비(>100:1) 및 헤더 크기 위조(64 B 선언 → 200 KB 스트림 팽창) 모두 INPUT_TOO_LARGE로 즉시 차단', async () => {
    const hugeXml = `<hs:sec>${'<hp:p><hp:run><hp:t>반복폭탄데이터</hp:t></hp:run></hp:p>'.repeat(5_000)}</hs:sec>`;
    // (1a) 정직한 헤더 고압축비 폭탄
    const honestBomb = buildTestZip([
      { name: 'mimetype', content: 'application/hwp+zip', method: 0 },
      { name: 'Contents/section0.xml', content: hugeXml, method: 8 },
    ]);
    const r1 = await parseLocalOfficeDocument(honestBomb, 'bomb1.hwpx');
    assertSafeS11Error(r1, 'INPUT_TOO_LARGE');

    // (1b) 헤더 비압축 크기를 64 B로 속인 스트리밍 폭탄 (스트리밍 디코더가 실시간 누적 비율로 중단)
    const spoofedBomb = buildTestZip([
      { name: 'mimetype', content: 'application/hwp+zip', method: 0 },
      { name: 'Contents/section0.xml', content: hugeXml, method: 8, spoofUncompressedSize: 64 },
    ]);
    const r2 = await parseLocalOfficeDocument(spoofedBomb, 'bomb2.hwpx');
    assertSafeS11Error(r2, 'INPUT_TOO_LARGE');
  });

  it('픽스처 2 [S-3 경로 조작]: ../ · 절대경로 · 백슬래시 · NUL · 중복 엔트리명을 전부 SYNTAX_PARSE_ERROR로 거부', async () => {
    for (const evilName of [
      '../../etc/passwd',
      '/Contents/section0.xml',
      'Contents\\section0.xml',
      'Contents/section0.xml\u0000.txt',
    ]) {
      const zip = buildTestZip([{ name: evilName, content: '<sec/>', method: 0 }]);
      const res = await parseLocalOfficeDocument(zip, 'traversal.hwpx');
      assertSafeS11Error(res, 'SYNTAX_PARSE_ERROR');
    }

    // 대소문자만 다른 중복 이름 거부
    const dupZip = buildTestZip([
      { name: 'Contents/section0.xml', content: '<sec/>', method: 0 },
      { name: 'contents/SECTION0.xml', content: '<sec/>', method: 0 },
    ]);
    assertSafeS11Error(await parseLocalOfficeDocument(dupZip, 'dup.hwpx'), 'SYNTAX_PARSE_ERROR');
  });

  it('픽스처 3 [S-5 DOCTYPE / ENTITY XXE]: 외부 엔터티 및 Billion Laughs 선언 시 즉시 SYNTAX_PARSE_ERROR로 거부', async () => {
    const xxeXml = `<?xml version="1.0"?>
      <!DOCTYPE lolz [
        <!ENTITY xxe SYSTEM "file:///etc/passwd">
      ]>
      <hs:sec><hp:p><hp:run><hp:t>&xxe;</hp:t></hp:run></hp:p></hs:sec>`;
    const zip = buildTestZip([
      { name: 'mimetype', content: 'application/hwp+zip', method: 0 },
      { name: 'Contents/section0.xml', content: xxeXml },
    ]);
    assertSafeS11Error(await parseLocalOfficeDocument(zip, 'xxe.hwpx'), 'SYNTAX_PARSE_ERROR');
  });

  it('픽스처 4 [S-8 외부 rels & 외부 폰트 API]: TargetMode="External" 자동 네트워크 요청 0건 + 외부 폰트 허용 옵션 시도 시 S-11 에러 종료', async () => {
    const fetchSpy = vi.fn();
    const prevFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    try {
      const extRelsPptx = buildTestZip([
        {
          name: '[Content_Types].xml',
          content: `<Types><Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/></Types>`,
        },
        {
          name: 'ppt/slides/_rels/slide1.xml.rels',
          content: `<Relationships>
            <Relationship Id="rId1" Type="hyperlink" Target="https://evil.example.com/beacon" TargetMode="External"/>
            <Relationship Id="rId2" Type="image" Target="file:///etc/shadow" TargetMode="External"/>
          </Relationships>`,
        },
        {
          name: 'ppt/slides/slide1.xml',
          content: `<p:sld xmlns:p="urn:p" xmlns:a="urn:a" xmlns:r="urn:r"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:rPr><a:hlinkClick r:id="rId1"/></a:rPr><a:t>외부 링크 문구</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
        },
      ]);

      // (4a) 외부 폰트 로더 활성화 시도는 즉시 S-8 에러로 종료
      const unsafeFontAttempt = await parseLocalOfficeDocument(extRelsPptx, 'ext.pptx', {
        allowExternalFonts: true,
      });
      assertSafeS11Error(unsafeFontAttempt, 'SYNTAX_PARSE_ERROR');

      // (4b) 기본 안전 파싱 시 네트워크 호출 0회, file:// 스킴은 제거되고 텍스트로만 남음
      const safeRes = await parseLocalOfficeDocument(extRelsPptx, 'ext.pptx');
      expect(fetchSpy.mock.calls.length).toBe(0);
      expect(safeRes.ok).toBe(true);
      if (safeRes.ok) {
        expect(safeRes.externalRelCount).toBe(2);
        expect(safeRes.markdown).not.toContain('/etc/shadow');
        expect(safeRes.markdown).toContain('외부 링크 문구 (https://evil.example.com/beacon)');
      }
    } finally {
      globalThis.fetch = prevFetch;
    }
  });

  it('픽스처 5 [S-5/S-6 깨진 XML · 깊이 >256 · Worker 10초 타임아웃]: 태그 불일치·중첩 초과·무한 대기 워커 모두 S-11 에러 종료', async () => {
    const brokenZip = buildTestZip([
      { name: 'mimetype', content: 'application/hwp+zip', method: 0 },
      { name: 'Contents/section0.xml', content: '<hs:sec><hp:p><hp:t>닫히지않음</hp:p></hs:sec>' },
    ]);
    assertSafeS11Error(await parseLocalOfficeDocument(brokenZip, 'broken.hwpx'), 'SYNTAX_PARSE_ERROR');

    // 깊이 260 중첩 (> DOC_IMPORT_LIMITS.maxXmlDepth 256)
    const depthN = DOC_IMPORT_LIMITS.maxXmlDepth + 4;
    const deepXml = `${'<g>'.repeat(depthN)}깊이초과${'</g>'.repeat(depthN)}`;
    const deepZip = buildTestZip([
      { name: 'mimetype', content: 'application/hwp+zip', method: 0 },
      { name: 'Contents/section0.xml', content: deepXml },
    ]);
    assertSafeS11Error(await parseLocalOfficeDocument(deepZip, 'deep.hwpx'), 'SYNTAX_PARSE_ERROR');

    // Worker 타임아웃 시 terminate() 호출 및 COMPILE_TIMEOUT 반환 검증
    let terminated = false;
    const timeoutRes = await parseLocalOfficeDocumentInWorker(brokenZip, 'hang.hwpx', {
      limits: { workerTimeoutMs: 15 },
      createWorker: () => ({
        onmessage: null,
        onerror: null,
        postMessage() {
          // 의도적 무응답 (무한 루프 시뮬레이션)
        },
        terminate() {
          terminated = true;
        },
      }),
    });
    expect(terminated).toBe(true);
    assertSafeS11Error(timeoutRes, 'COMPILE_TIMEOUT');
  });

  it('픽스처 6 [S-10 0바이트 파일]: 빈 입력을 SYNTAX_PARSE_ERROR로 즉시 거부', async () => {
    assertSafeS11Error(await parseLocalOfficeDocument(new Uint8Array(0), 'empty.hwpx'), 'SYNTAX_PARSE_ERROR');
    assertSafeS11Error(await parseLocalOfficeDocument(new Uint8Array(0), 'empty.pptx'), 'SYNTAX_PARSE_ERROR');
  });

  it('픽스처 7 [S-10 암호화 · 배포용 문서 · 매크로 .pptm · 매직 불일치]: 전부 S-11 에러로 안전 거부', async () => {
    // (7a) ZIP GP bit 0 암호화 플래그
    const encZip = buildTestZip([
      { name: 'Contents/section0.xml', content: '<sec/>', method: 0, gpFlag: 0x0001 },
    ]);
    assertSafeS11Error(await parseLocalOfficeDocument(encZip, 'encrypted.hwpx'), 'SYNTAX_PARSE_ERROR');

    // (7b) HWPX META-INF/manifest.xml <encryption-data> 포함
    const hwpxEncManifest = buildTestZip([
      { name: 'mimetype', content: 'application/hwp+zip', method: 0 },
      { name: 'META-INF/manifest.xml', content: '<manifest><file-entry><encryption-data/></file-entry></manifest>' },
      { name: 'Contents/section0.xml', content: '<hs:sec><hp:p><hp:t>비밀</hp:t></hp:p></hs:sec>' },
    ]);
    assertSafeS11Error(await parseLocalOfficeDocument(hwpxEncManifest, 'manifest-enc.hwpx'), 'SYNTAX_PARSE_ERROR');

    // (7c) MS Office 암호화 .pptx (OLE2 D0CF11E0 EncryptedPackage 래퍼를 .pptx 확장자로 위장)
    const oleEncryptedPptx = buildFakeHwp5Ole(0x02);
    assertSafeS11Error(await parseLocalOfficeDocument(oleEncryptedPptx, 'encrypted.pptx'), 'SYNTAX_PARSE_ERROR');

    // (7d) HWP 5.0 암호화(bit 1) 및 배포용 문서(bit 2) 거부
    assertSafeS11Error(await parseLocalOfficeDocument(buildFakeHwp5Ole(0x02), 'secret.hwp'), 'SYNTAX_PARSE_ERROR');
    assertSafeS11Error(await parseLocalOfficeDocument(buildFakeHwp5Ole(0x04), 'dist.hwp'), 'SYNTAX_PARSE_ERROR');

    // (7e) vbaProject.bin 매크로가 숨겨진 위장 .pptx 거부
    const macroDisguised = buildTestZip([
      {
        name: '[Content_Types].xml',
        content: `<Types><Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/></Types>`,
      },
      { name: 'ppt/vbaProject.bin', content: new Uint8Array([1, 2, 3, 4]), method: 0 },
      { name: 'ppt/slides/slide1.xml', content: '<p:sld/>' },
    ]);
    assertSafeS11Error(await parseLocalOfficeDocument(macroDisguised, 'macro.pptx'), 'UNSUPPORTED_BROWSER');
    assertSafeS11Error(await parseLocalOfficeDocument(macroDisguised, 'macro.pptm'), 'UNSUPPORTED_BROWSER');
  });
});
