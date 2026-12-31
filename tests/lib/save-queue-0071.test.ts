import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SaveQueue } from '../../src/lib/save-queue';

describe('0071 LOW-744-1 SaveQueue', () => {
  it('조판 예약 전에는 즉시 저장', () => {
    expect(new SaveQueue().request(true)).toBe('now');
  });
  it('조판 대기 중 저장은 1회 보관 후 최신 결과에서 실행, 그 뒤는 즉시', () => {
    const q = new SaveQueue();
    q.markStale();
    expect(q.request(true)).toBe('queued');
    expect(q.request(true)).toBe('queued'); // 연타해도 1회
    q.markStale(); // 입력 계속: 이전 결과는 무시되고 최신 결과를 기다림
    expect(q.fresh()).toBe(true);
    expect(q.fresh()).toBe(false);
    expect(q.request(true)).toBe('now');
  });
  it('iOS·인앱(제스처 필요)은 대기열 없이 막음', () => {
    const q = new SaveQueue();
    q.markStale();
    expect(q.request(false)).toBe('blocked');
    expect(q.fresh()).toBe(false);
  });
  it('오류·삭제 시 보관된 저장 폐기', () => {
    const q = new SaveQueue();
    q.markStale();
    q.request(true);
    q.cancel();
    expect(q.isPending).toBe(false);
    expect(q.fresh()).toBe(false);
  });
  it('app.ts 배선: 예약 직후 markStale, 결과에서 fresh, 오류·wipe에서 cancel', () => {
    const app = readFileSync('src/ui/app.ts', 'utf8');
    expect(app).toMatch(/controller\.schedule\(fullTypst\);\s*saveQueue\.markStale\(\);/);
    expect(app).toMatch(/setLatestPdf\(res\.pdf\);[\s\S]{0,200}if \(saveQueue\.fresh\(\)\) doExportPdf\(\);/);
    expect(app.match(/saveQueue\.cancel\(\)/g)?.length).toBe(3);
    expect(app).toContain('saveQueue.request(!env.isIOS && !env.isInAppBrowser)');
  });
});
