import { describe, expect, it } from 'vitest';
import { buildRpagePayload, importLocalFile, parseRpage, serializeRpage } from '../../src/lib/rpage-io';
import { parseZones, type DocZones } from '../../src/lib/zones';

// 1251 배선 A: 손으로 만든 JSON이 아니라 실제 저장·열기 함수로 왕복한다.
const MD = '# 제목\n\n첫 구역 글\n\n둘째 구역 글\n';
const zones = parseZones(
  {
    version: 1,
    zones: [
      { id: 'a', kind: 'callout', range: { start: 6, end: 13 }, label: '표지', style: { columns: 3, marginMm: 15, fontPt: 10.5 }, locked: true },
      { id: 'b', kind: 'aside', range: { start: 14, end: 21 }, aiEdit: true, style: { columns: 4 } },
    ],
  },
  MD.length,
) as DocZones;
const save = (extra?: Parameters<typeof serializeRpage>[5], md = MD) => serializeRpage('report', md, undefined, undefined, undefined, extra);

describe('1251 배선 A: .rpage 구역 왕복', () => {
  it('1. 이름·종류·범위·잠금·AI 허용·단 수·여백·글자와 문서 단 수가 그대로 돌아온다', () => {
    const back = parseRpage(save({ zones, columns: 2 }));
    expect(back.zones).toEqual(zones);
    expect(back.columns).toBe(2);
    expect(back.markdown).toBe(MD);
  });

  it('2. 파일로 열어도 같다', async () => {
    const back = await importLocalFile(new File([save({ zones, columns: 4 })], 'a.rpage'));
    expect(back.zones).toEqual(zones);
    expect(back.columns).toBe(4);
  });

  it('3. 구역 없는 문서는 새 필드를 만들지 않고 schemaVersion 1 그대로', () => {
    const p = buildRpagePayload('2col', MD);
    expect(Object.keys(p)).toEqual(['schemaVersion', 'app', 'preset', 'markdown', 'updatedAt']);
    expect(buildRpagePayload('2col', MD, undefined, undefined, undefined, { zones }).schemaVersion).toBe(1);
    const old = parseRpage(JSON.stringify({ schemaVersion: 1, app: 'repaginate', preset: 'outline', source: MD }));
    expect(old).toEqual({ preset: 'outline', markdown: MD, forwardCompat: false });
  });

  it('4. 본문 밖·겹침·상한 초과 구역과 잘못된 단 수는 버리고 글은 연다', () => {
    const z = (id: string, start: number, end: number) => ({ id, kind: 'block', range: { start, end } });
    const open = (extra: object, md = MD) => parseRpage(JSON.stringify({ schemaVersion: 1, app: 'repaginate', preset: 'report', markdown: md, ...extra }));
    expect(open({ zones: { version: 1, zones: [z('x', 0, MD.length + 1)] }, columns: 5 })).toEqual({ preset: 'report', markdown: MD, forwardCompat: false });
    expect(open({ zones: { version: 1, zones: [z('x', 0, 5), z('y', 3, 8)] } }).zones?.zones.length).toBe(1);
    const many = Array.from({ length: 40 }, (_, i) => z(`k${i}`, i, i + 1));
    expect(open({ zones: { version: 1, zones: many } }, 'x'.repeat(50)).zones?.zones.length).toBe(32);
    for (const bad of ['x', null, [], { version: 2, zones: [] }]) expect(open({ zones: bad }).zones).toBeUndefined();
  });
});
