import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { parseRpage, parseMeta, serializeRpage, importLocalFile, MAX_BYTES, FILE_TOO_LARGE_MESSAGE } from '../../src/lib/rpage-io';

const rpageJson = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ schemaVersion: 1, app: 'repaginate', preset: 'report', markdown: '# 제목', updatedAt: '2026-12-29T00:00:00Z', ...over });

describe('0038 .rpage v1 meta 예약 (533 H · 527 §3)', () => {
  it('meta 없는 v1 파일은 그대로(하위 호환), 직렬화에도 meta 키 없음', () => {
    const p = parseRpage(rpageJson());
    expect(p).toEqual({ preset: 'report', markdown: '# 제목', forwardCompat: false });
    expect(JSON.parse(serializeRpage('report', '# 제목'))).not.toHaveProperty('meta');
  });
  it('유효한 docId·rev는 읽고, 저장 왕복에서 보존', () => {
    const p = parseRpage(rpageJson({ meta: { docId: 'Ab_9-x', rev: 3 } }));
    expect(p.meta).toEqual({ docId: 'Ab_9-x', rev: 3 });
    const again = parseRpage(serializeRpage(p.preset, p.markdown, p.layout, p.meta));
    expect(again.meta).toEqual({ docId: 'Ab_9-x', rev: 3 });
    expect(again.markdown).toBe('# 제목');
  });
  it('2키 이내: 모르는 키·잘못된 값은 버림(에러 아님)', () => {
    expect(parseMeta({ docId: 'ok', rev: 1, share: 'x', password: 'y' })).toEqual({ docId: 'ok', rev: 1 });
    expect(parseMeta({ docId: '../x', rev: -1 })).toBeUndefined();
    expect(parseMeta({ docId: 'a'.repeat(65) })).toBeUndefined();
    expect(parseMeta({ rev: 1.5 })).toBeUndefined();
    expect(parseMeta({ rev: 0 })).toEqual({ rev: 0 });
    expect(parseMeta(null)).toBeUndefined();
    expect(parseMeta([1])).toBeUndefined();
    expect(parseRpage(rpageJson({ meta: 'x' }))).not.toHaveProperty('meta');
  });
  it('layout·BOM과 함께 왕복, 상위 버전 파일도 meta 보존', async () => {
    const f = new File(['\uFEFF' + rpageJson({ schemaVersion: 2, layout: { marginMm: 12, fontPt: 10 }, meta: { rev: 7 } })], 'x.rpage');
    await expect(importLocalFile(f)).resolves.toEqual({ preset: 'report', markdown: '# 제목', layout: { marginMm: 12, fontPt: 10 }, meta: { rev: 7 } });
    const md = new File(['# 노트'], 'n.md');
    await expect(importLocalFile(md)).resolves.toEqual({ markdown: '# 노트' });
  });
  it('2MB 상한은 meta 포함 직렬화에도 그대로', () => {
    const big = 'a'.repeat(MAX_BYTES);
    expect(() => serializeRpage('2col', big, undefined, { docId: 'd', rev: 1 })).toThrow(FILE_TOO_LARGE_MESSAGE);
  });
  it('v0.2 UI 비노출: app.ts는 meta를 저장에 싣기만 하고 화면에 쓰지 않음', () => {
    const src = readFileSync('src/ui/app.ts', 'utf8');
    expect(src.match(/exportRpage\(preset, textarea\.value, fileLayout, fileMeta, fileHf, \{ zones: zoneCtl\.doc\(\), columns: fileColumns \}\)/g)).toHaveLength(2); // 저장 버튼 · 복구 버튼
    expect(src).toMatch(/fileMeta = imported\.meta/);
    expect(src).not.toMatch(/fileMeta\??\.(docId|rev)/);
    expect(src).not.toMatch(/textContent\s*=.*fileMeta/);
  });
});
