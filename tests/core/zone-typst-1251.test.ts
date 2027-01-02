import { describe, expect, it } from 'vitest';
import { markdownToTypst } from '../../src/core/transpile';
import { BALANCED_COLUMNS_DEF, buildDocumentTypst, splitByZones } from '../../src/core/zone-typst';
import { parseZones, type DocZones, type ZoneStyle } from '../../src/lib/zones';
import { buildTypstPreamble } from '../../src/templates/presets';

// 1251 배선 B: 구역·문서 단 수가 Typst 소스에 실제로 들어간다.
const over = (text: string, part: string, style: ZoneStyle): DocZones => {
  const start = text.indexOf(part);
  return parseZones({ version: 1, zones: [{ id: 'z', kind: 'block', range: { start, end: start + part.length }, style }] }, text.length) as DocZones;
};
const make = (text: string, o: Partial<Parameters<typeof buildDocumentTypst>[0]> = {}) => buildDocumentTypst({ text, preset: 'report', isPro: true, ...o });

describe('1251 배선 B: 단 수 조판', () => {
  // MED-1301-1: 짧은 다단 글은 단 높이를 맞추므로, 기존 경로 비교는 긴 글로 한다.
  const LONG = `# 가\n\n${'나다라마바사 '.repeat(200)}`;

  it('1. 설정이 없으면 기존 결과와 글자까지 같다(6종)', () => {
    for (const preset of ['2col', 'outline', 'report', 'academic', 'book', 'handout'] as const) {
      const text = preset === '2col' ? LONG : '# 가\n\n나';
      expect(make(text, { preset })).toBe(`${buildTypstPreamble(preset, true)}\n${markdownToTypst(text)}`);
      expect(make(text, { preset, zones: parseZones({ version: 1, zones: [{ id: 'z', kind: 'block', range: { start: 0, end: 2 } }] }, text.length) })).toBe(make(text, { preset }));
    }
  });

  it('2. 긴 글의 문서 단 수 2~4는 쪽 단 수로 들어간다', () => {
    for (const n of [2, 3, 4] as const) {
      for (const preset of ['2col', 'outline', 'report', 'academic', 'book', 'handout'] as const) {
        const out = make(LONG, { preset, columns: n });
        expect(out.match(/, columns: (\d)/)?.[1]).toBe(String(n));
        expect(out).toContain('#set columns(gutter: 7mm)');
      }
    }
    expect(make('글', { preset: '2col', columns: 1 })).not.toContain('columns:');
    expect(make('글', { preset: '2col', columns: 1 })).not.toContain('rpcols');
  });

  it('2b. MED-1301-1: 짧은 다단 글은 단 높이 맞춤으로 감싼다', () => {
    const out = make('# 가\n\n나', { preset: '2col', isPro: false });
    expect(out).toContain(BALANCED_COLUMNS_DEF);
    expect(out).toContain('#rpcols(2)[\n');
    expect(out).not.toContain(', columns: ');
  });

  it('2c. 쪽 나눔·각주가 있으면 짧아도 쪽 단을 그대로 쓴다', () => {
    for (const text of ['하나\n\n\\newpage\n\n둘', '글^[각주]']) {
      const out = make(text, { preset: '2col', isPro: false });
      expect(out).not.toContain('rpcols');
      expect(out).toContain(', columns: 2');
    }
  });

  it('2d. LOW-1309-1: Pro 판형은 짧아도 출력이 그대로다', () => {
    const text = '# 가\n\n나';
    expect(make(text, { preset: 'academic', columns: 2 })).not.toContain('rpcols');
  });

  it('3. 구역 단 수 2~4는 그 구역만 감싸고, 쪽 단 수는 1로 둔다', () => {
    const text = '앞 글\n\n가운데 글\n\n뒤 글';
    for (const n of [2, 3, 4] as const) {
      const out = make(text, { zones: over(text, '가운데 글', { columns: n }) });
      expect(out).toContain(BALANCED_COLUMNS_DEF);
      expect(out).toContain(`#rpcols(${n})[\n가운데 글\n]`);
      expect(out.match(/#rpcols\(/g)?.length).toBe(1);
      expect(out).not.toContain(', columns: ');
    }
  });

  it('4. 2단 프리셋 안의 1단 구역은 폭 전체를 쓰고 나머지는 2단으로 남는다', () => {
    const text = '앞 글\n\n가운데 글\n\n뒤 글';
    const out = make(text, { preset: '2col', zones: over(text, '가운데 글', { columns: 1 }) });
    expect(out.match(/#rpcols\(2\)\[/g)?.length).toBe(2);
    expect(out).not.toMatch(/#rpcols\(2\)\[\s*가운데/);
  });

  it('5. 구역이 줄·코드·표 중간에서 시작해도 쪼개지 않고 글은 하나도 안 빠진다', () => {
    const text = '머리\n```js\nlet a = 1;\nlet b = 2;\n```\n| 가 | 나 |\n|---|---|\n| 1 | 2 |\n꼬리 글\n';
    for (let s = 0; s < text.length - 1; s += 1) {
      for (const len of [1, 7, 23]) {
        const end = Math.min(text.length, s + len);
        const zones = parseZones({ version: 1, zones: [{ id: 'z', kind: 'block', range: { start: s, end }, style: { columns: 3 } }] }, text.length);
        const segs = splitByZones(text, zones);
        expect(segs.map((x) => x.text).join('')).toBe(text);
        for (const x of segs) expect((x.text.match(/```/g)?.length ?? 0) % 2).toBe(0);
        expect(segs.filter((x) => x.text.includes('|---|')).every((x) => x.text.includes('| 가 |') && x.text.includes('| 1 |'))).toBe(true);
      }
    }
  });

  it('6. 구역 안의 쪽 나눔은 단 밖으로 꺼낸다(Typst는 상자 안 쪽 나눔을 거부한다)', () => {
    const text = '하나\n\n\\newpage\n\n둘';
    const out = make(text, { zones: over(text, text, { columns: 2 }) });
    expect(out.match(/#rpcols\(2\)\[/g)?.length).toBe(2);
    expect(out).toMatch(/\]\n\n#pagebreak\(weak: true\)\n#rpcols/);
    expect(make(text, { preset: 'book', zones: over(text, '둘', { columns: 2 }) })).toContain('#show heading.where(level: 1): it => block(');
  });

  it('7. 잘못된 단 수는 구역 정화에서 버려진다', () => {
    for (const bad of [0, 5, '3', 2.5]) expect(parseZones({ version: 1, zones: [{ id: 'z', kind: 'block', range: { start: 0, end: 1 }, style: { columns: bad } }] }, 3)?.zones[0].style).toBeUndefined();
  });
});
