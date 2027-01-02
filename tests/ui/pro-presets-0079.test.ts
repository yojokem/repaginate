import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { parseRpage, serializeRpage, VALID_PRESETS } from '../../src/lib/rpage-io';
import { buildSafePayload } from '../../src/lib/analytics';
import { parsePrefillParams } from '../../src/lib/prefill';
import { buildTypstPreamble, PRO_PRESET_IDS } from '../../src/templates/presets';
import { presetFromAltDigitCode, proFallbackNotice } from '../../src/ui/app';
import { onRequestPost } from '../../functions/e';

// 0079 (808 · 810 §8): Pro 판형 UI 배선 + 동기화 4곳(VALID_PRESETS · e.ts · analytics · prefill 무료 유지)
describe('0079 Pro 판형 배선', () => {
  it('1. .rpage 왕복에서 Pro preset id를 보존한다(무료 상태에서도 id 유지)', () => {
    for (const id of PRO_PRESET_IDS) {
      expect(VALID_PRESETS.has(id)).toBe(true);
      expect(parseRpage(serializeRpage(id, '# 제목')).preset).toBe(id);
    }
    expect(parseRpage(JSON.stringify({ schemaVersion: 1, app: 'repaginate', preset: 'zine', markdown: 'x' })).preset).toBe('2col');
  });

  it('2. 무료 상태 렌더는 fallback 판형과 바이트 동일(academic·book -> report, handout -> outline)', () => {
    expect(buildTypstPreamble('academic', false)).toBe(buildTypstPreamble('report', false));
    expect(buildTypstPreamble('book', false)).toBe(buildTypstPreamble('report', false));
    expect(buildTypstPreamble('handout', false)).toBe(buildTypstPreamble('outline', false));
  });

  it('3. fallback 안내는 노출명만 쓰고 내부 id를 노출하지 않는다', () => {
    expect(proFallbackNotice('academic', false)).toBe('논문 판형은 Pro에서 사용할 수 있어요. A4 리포트 판형으로 열었습니다.');
    expect(proFallbackNotice('handout', false)).toBe('핸드아웃 판형은 Pro에서 사용할 수 있어요. 개조식 판형으로 열었습니다.');
    for (const id of PRO_PRESET_IDS) expect(proFallbackNotice(id, false)).not.toContain(id);
    expect(proFallbackNotice('book', true)).toBeNull();
    expect(proFallbackNotice('report', false)).toBeNull();
  });

  it('4. Alt+1/2/3과 URL 프리필은 무료 3종만(Pro 판형 진입 경로 0)', () => {
    expect(presetFromAltDigitCode('Digit4')).toBeNull();
    expect(parsePrefillParams('?preset=academic').preset).toBeNull();
    expect(parsePrefillParams('?preset=report').preset).toBe('report');
  });

  it('5. 클라이언트 payload와 /e 서버가 같은 6종을 받는다', async () => {
    for (const id of PRO_PRESET_IDS) {
      expect(buildSafePayload('preset_change', { preset: id }).preset).toBe(id);
      const writeDataPoint = vi.fn();
      await onRequestPost({
        request: new Request('https://repaginate.pages.dev/e', { method: 'POST', headers: { Origin: 'https://repaginate.app' }, body: JSON.stringify({ ev: 'preset_change', preset: id }) }),
        env: { FUNNEL_AE: { writeDataPoint } },
      });
      expect(JSON.stringify(writeDataPoint.mock.calls[0][0])).toContain(id);
    }
    expect(buildSafePayload('preset_change', { preset: 'zine' as never }).preset).toBeUndefined();
  });

  it('6. change-tracking.ts는 타입 전용(런타임 export 0) · 앱에서 import 0', () => {
    const src = readFileSync('src/lib/change-tracking.ts', 'utf8');
    expect(src).not.toMatch(/^export (const|function|class|let|var)\b/m);
    expect(readFileSync('src/ui/app.ts', 'utf8')).not.toContain('change-tracking');
  });
});
