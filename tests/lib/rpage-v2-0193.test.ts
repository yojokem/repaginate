import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { crc32 } from '../../src/lib/doc-export/zip';
import { importLocalFile, serializeRpage, FILE_TOO_LARGE_V2_MESSAGE, INVALID_RPAGE_MESSAGE } from '../../src/lib/rpage-io';
import { buildRpageV2, guessLanguage, parseRpageV2, RPAGE_MIME, type RpageV2Input } from '../../src/lib/rpage-v2';
import { inspectAndOpenZip } from '../../src/lib/doc-import/zip-guard';
import { parseZones } from '../../src/lib/zones';

// 0193 축1: 실제 저장·열기 함수로 왕복하고, 1266-클로드B의 악성 ZIP 조건을 하나씩 만들어 넣는다.
const MD = '# 제목 <b>\n\n첫 글 **굵게** [링크](https://a.example) [나쁨](javascript:alert(1)) ^[각주]\n\n| 가 | 나 |\n|---|--:|\n| 1 | 2 |\n\n<script>alert(1)</script>\n\n끝 글\n';
const zones = parseZones(
  {
    version: 1,
    zones: [
      { id: 'a', kind: 'box', range: { start: 0, end: 8 }, label: '표지', style: { fontPt: 10.5 }, locked: true },
      { id: '__proto__', kind: 'callout', range: { start: 10, end: 14 }, aiEdit: true },
      { id: 'c', kind: 'block', range: { start: MD.indexOf('끝'), end: MD.length }, style: { columns: 4, marginMm: 12 } },
    ],
  },
  MD.length,
);
const input: RpageV2Input = {
  preset: 'book', markdown: MD, zones, columns: 3,
  layout: { marginMm: 15, fontPt: 9.5 }, meta: { docId: 'doc-1', rev: 4 },
  hf: { header: '머리', footerText: '바닥', numbering: 'n' }, createdAt: '2026-12-01T00:00:00.000Z',
};
const NOW = new Date('2027-01-02T11:00:00Z');
const dec = new TextDecoder();

interface Raw { name: string; data: Uint8Array; method: number; localName?: string; attr?: number; flag?: number; size?: number }
/** 쓰기 함수를 거치지 않는 손 ZIP. 필드를 일부러 어긋나게 만들 수 있다. */
function rawZip(files: Raw[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const cds: Uint8Array[] = [];
  let off = 0;
  for (const f of files) {
    const body = f.method === 8 ? new Uint8Array(deflateRawSync(f.data)) : f.data;
    const ln = enc.encode(f.localName ?? f.name);
    const cn = enc.encode(f.name);
    const crc = crc32(f.data);
    const l = new DataView(new ArrayBuffer(30));
    l.setUint32(0, 0x04034b50, true); l.setUint16(6, 0x800 | (f.flag ?? 0), true); l.setUint16(8, f.method, true); l.setUint32(14, crc, true);
    l.setUint32(18, body.length, true); l.setUint32(22, f.size ?? f.data.length, true); l.setUint16(26, ln.length, true);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(8, 0x800 | (f.flag ?? 0), true); c.setUint16(10, f.method, true); c.setUint32(16, crc, true);
    c.setUint32(20, body.length, true); c.setUint32(24, f.size ?? f.data.length, true); c.setUint16(28, cn.length, true); c.setUint32(38, (f.attr ?? 0) >>> 0, true); c.setUint32(42, off, true);
    parts.push(new Uint8Array(l.buffer), ln, body);
    cds.push(new Uint8Array(c.buffer), cn);
    off += 30 + ln.length + body.length;
  }
  const cd = cds.reduce((n, x) => n + x.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cd, true); e.setUint32(16, off, true);
  const all = [...parts, ...cds, new Uint8Array(e.buffer)];
  const out = new Uint8Array(all.reduce((n, x) => n + x.length, 0));
  let p = 0;
  for (const x of all) { out.set(x, p); p += x.length; }
  return out;
}
const NAMES = ['mimetype', 'manifest.json', 'document.ir.json', 'content.md', 'styles.json', 'preview.html'];
async function parts(src: RpageV2Input = input): Promise<Raw[]> {
  const zip = inspectAndOpenZip(await buildRpageV2(src, NOW));
  return Promise.all(NAMES.map(async (name) => ({ name, data: new TextEncoder().encode(await zip.extractTextPart(name)), method: 0 })));
}
const file = (bytes: Uint8Array) => new File([bytes as unknown as BlobPart], 'x.rpage');
const edit = (list: Raw[], name: string, fn: (s: string) => string): Raw[] => list.map((f) => (f.name === name ? { ...f, data: new TextEncoder().encode(fn(dec.decode(f.data))) } : f));

describe('0193 .rpage v2 왕복', () => {
  it('1. 글·판형·구역(종류·이름·잠금·AI·단·여백·글자)·문서 단·머리글·meta·만든 시각이 그대로 돌아온다', async () => {
    const back = await importLocalFile(file(await buildRpageV2(input, NOW)));
    expect(back).toEqual({ ...input, forwardCompat: false, integrity: 'ok', hasUnread: false });
  });

  it('2. 구역·설정이 없는 글도 같다, CRLF·이모지·빈 글 보존', async () => {
    for (const markdown of ['', 'a\r\nb\r\n', '😀 글\u2028끝', '```js\nlet a=`x`;\n```']) {
      expect(await parseRpageV2(await buildRpageV2({ preset: '2col', markdown }, NOW))).toMatchObject({ preset: '2col', markdown, integrity: 'ok' });
    }
  });

  it('3. 구역 32개를 사이 글과 함께 저장해도 하나도 안 빠진다', async () => {
    const markdown = Array.from({ length: 32 }, (_, i) => `사이${i}\n구역${i}\n`).join('');
    const many = parseZones({ version: 1, zones: Array.from({ length: 32 }, (_, i) => { const t = `구역${i}\n`; const start = markdown.indexOf(t); return { id: `k${i}`, kind: 'block', range: { start, end: start + t.length } }; }) }, markdown.length);
    expect((await parseRpageV2(await buildRpageV2({ preset: 'report', markdown, zones: many }, NOW))).zones).toEqual(many);
  });

  it('4. mimetype이 첫 항목·무압축이고, 같은 입력은 바이트까지 같다', async () => {
    const a = await buildRpageV2(input, NOW);
    expect(dec.decode(a.subarray(30, 38))).toBe('mimetype');
    expect(dec.decode(a.subarray(38, 38 + RPAGE_MIME.length))).toBe(RPAGE_MIME);
    expect(Buffer.from(a).equals(Buffer.from(await buildRpageV2(input, NOW)))).toBe(true);
  });

  it('5. 구 v1 JSON 파일은 그대로 열린다', async () => {
    const back = await importLocalFile(new File([serializeRpage('outline', MD, undefined, undefined, undefined, { columns: 2 })], 'old.rpage'));
    expect(back).toEqual({ preset: 'outline', markdown: MD, columns: 2 });
  });

  it('6. preview.html: 스크립트·외부 주소 불러오기 0, 글자 이스케이프, CSP', async () => {
    const html = dec.decode((await parts()).find((f) => f.name === 'preview.html')!.data);
    expect(html).toContain(`content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"`);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toMatch(/<script|<iframe|<img|<link|<object|<svg|\son\w+=|javascript:[^<]*"|url\(|@import/i);
    expect(html).toContain('column-count:4');
  });

  it('7. PDF는 있을 때만 담고 entryPoints에 적는다', async () => {
    const z = inspectAndOpenZip(await buildRpageV2({ ...input, pdf: new Uint8Array([37, 80, 68, 70]) }, NOW));
    expect(z.hasEntry('preview.pdf')).toBe(true);
    expect(JSON.parse(await z.extractTextPart('manifest.json')).entryPoints.pdf).toBe('preview.pdf');
    expect(inspectAndOpenZip(await buildRpageV2(input, NOW)).hasEntry('preview.pdf')).toBe(false);
  });

  it('8. 언어 어림: 가나·한글·그 밖', () => {
    expect([guessLanguage('こんにちは 世界'), guessLanguage('안녕 の'), guessLanguage('hello')]).toEqual(['ja', 'ko', 'en']);
  });
});

describe('0193 .rpage v2 악성 파일 (1266 Z-1~Z-8)', () => {
  const rejects = async (files: Raw[], message: string = INVALID_RPAGE_MESSAGE) => expect(importLocalFile(file(rawZip(files)))).rejects.toThrow(message);
  const extra = (name: string, o: Partial<Raw> = {}): Raw => ({ name, data: new Uint8Array([1]), method: 0, ...o });

  it('0. 손 ZIP 자체는 정상이면 열린다(대조군)', async () => {
    expect((await importLocalFile(file(rawZip(await parts())))).integrity).toBe('ok');
    expect((await importLocalFile(file(rawZip((await parts()).map((f, i) => ({ ...f, method: i ? 8 : 0 })))))).markdown).toBe(MD);
  });

  it('Z-1. 경로 순회·절대 경로·역슬래시·드라이브·NUL·빈 이름·심링크 거부', async () => {
    const p = await parts();
    for (const n of ['../x', 'assets/../../x', '/etc/x', 'a\\b', 'C:/x', 'a\0b', '']) await rejects([...p, extra(n)]);
    await rejects([...p, extra('assets/l', { attr: 0xa1ff0000 })]);
  });

  it('Z-1. 표에 없는 이름은 무시한다', async () => {
    expect((await importLocalFile(file(rawZip([...(await parts()), extra('run.sh')])))).integrity).toBe('ok');
  });

  it('Z-2. 압축 폭탄·거짓 크기·항목 수·암호화·모르는 압축 거부', async () => {
    const p = await parts();
    const bomb = new Uint8Array(20 * 1024 * 1024);
    await rejects(p.map((f) => (f.name === 'content.md' ? { ...f, data: bomb, method: 8 } : f)), FILE_TOO_LARGE_V2_MESSAGE);
    await rejects(p.map((f) => (f.name === 'content.md' ? { ...f, data: new Uint8Array(3 * 1024 * 1024).fill(65), method: 8, size: 100 } : f)), FILE_TOO_LARGE_V2_MESSAGE);
    // 글 상한(2 MB) 안이어도 압축비 100을 넘으면 거부
    await rejects(p.map((f) => (f.name === 'content.md' ? { ...f, data: new Uint8Array(1024 * 1024).fill(65), method: 8 } : f)), FILE_TOO_LARGE_V2_MESSAGE);
    await rejects([...p, ...Array.from({ length: 2000 }, (_, i) => extra(`assets/${i}`))], FILE_TOO_LARGE_V2_MESSAGE);
    await rejects(p.map((f) => (f.name === 'content.md' ? { ...f, flag: 1 } : f)));
    await rejects(p.map((f) => (f.name === 'content.md' ? { ...f, method: 12 } : f)));
  });

  it('Z-3. 이름 중복(대소문자)·목록과 다른 로컬 이름 거부', async () => {
    const p = await parts();
    await rejects([...p, extra('CONTENT.md')]);
    await rejects(p.map((f) => (f.name === 'content.md' ? { ...f, localName: 'contenx.md' } : f)));
  });

  it('Z-4. mimetype 누락·순서·값, 필수 항목 누락, 낮은 버전 거부 · 높은 버전은 연다', async () => {
    const p = await parts();
    await rejects(p.slice(1));
    await rejects([p[1], p[0], ...p.slice(2)]);
    await rejects(edit(p, 'mimetype', () => 'application/zip'));
    await rejects(p.map((f) => (f.name === 'mimetype' ? { ...f, method: 8 } : f))); // LOW-1282-1: 압축된 mimetype
    for (const n of NAMES.slice(1, 5)) await rejects(p.filter((f) => f.name !== n));
    await rejects(edit(p, 'manifest.json', (s) => s.replace('"formatVersion": 2', '"formatVersion": 1')));
    await rejects(edit(p, 'manifest.json', (s) => s.replace('"format": "rpage"', '"format": "zip"')));
    expect((await parseRpageV2(rawZip(edit(p, 'manifest.json', (s) => s.replace('"formatVersion": 2', '"formatVersion": 3'))))).forwardCompat).toBe(true);
  });

  it('Z-5. __proto__·모르는 키·잘못된 값은 버리고 전역을 더럽히지 않는다', async () => {
    const p = edit(await parts(), 'styles.json', () => '{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}},"preset":"x","columns":9,"layout":{"marginMm":1},"zones":5}');
    const back = await parseRpageV2(rawZip(edit(p, 'document.ir.json', () => '{"zones":[{"explicit":true,"id":"q","range":{"from":0,"to":99999}},{"explicit":true,"id":"r","range":{"from":0,"to":3},"__proto__":{"locked":true}},null]}')));
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(back.preset).toBe('2col');
    expect(back.columns).toBeUndefined();
    expect(back.zones?.zones).toEqual([{ id: 'r', kind: 'block', range: { start: 0, end: 3 } }]);
  });

  it('Z-6·7. preview.html·assets·history에 무엇이 들어도 읽지 않고, 첨부가 있다고 알린다', async () => {
    const p = edit(await parts(), 'preview.html', () => '<script>boom()</script>');
    const back = await parseRpageV2(rawZip([...p, extra('assets/x.svg', { data: new TextEncoder().encode('<svg onload=boom()>') }), extra('history/index.json')]));
    expect(back.integrity).toBe('ok');
    expect(back.hasUnread).toBe(true);
    expect(JSON.stringify(back)).not.toContain('boom');
  });

  it('Z-8. 글·구역·스타일·해시 중 하나라도 바뀌면 mismatch', async () => {
    const p = await parts();
    for (const n of ['content.md', 'document.ir.json', 'styles.json']) expect((await parseRpageV2(rawZip(edit(p, n, (s) => `${s} `)))).integrity).toBe('mismatch');
    expect((await parseRpageV2(rawZip(edit(p, 'manifest.json', (s) => s.replace('"integrity"', '"x"'))))).integrity).toBe('mismatch');
  });
});
