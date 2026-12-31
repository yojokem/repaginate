import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SaveQueue } from '../../src/lib/save-queue';

describe('0072 761-Muse cancel 후 상태줄 약속 문구 잔류 0', () => {
  it('cancel()은 보관된 저장을 버렸을 때만 true', () => {
    const q = new SaveQueue();
    expect(q.cancel()).toBe(false);
    q.markStale();
    q.request(true);
    expect(q.cancel()).toBe(true);
    expect(q.cancel()).toBe(false);
  });
  it('app.ts: 오류 2곳은 버렸을 때 상태줄을 덮고, wipe는 성공 문구가 덮는다', () => {
    const app = readFileSync('src/ui/app.ts', 'utf8');
    expect(app.match(/if \(saveQueue\.cancel\(\)\) statusEl\.textContent = SAVE_CANCELLED;/g)?.length).toBe(2);
    expect(app).toMatch(/saveQueue\.cancel\(\); \/\/ 0071[\s\S]*statusEl\.textContent = '이 기기의 임시 기록을 모두 지웠습니다\.';/);
  });
});
