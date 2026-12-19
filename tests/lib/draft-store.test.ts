import { describe, it, expect } from 'vitest';
import { MAX_DRAFT_BYTES, saveDraft, loadDraft } from '../../src/lib/draft-store';

describe('draft-store (#298 + #296 2 MB 상한)', () => {
  it('초안 상한은 2 MB 로 통일돼 있다', () => {
    expect(MAX_DRAFT_BYTES).toBe(2 * 1024 * 1024);
  });

  it('2 MB 초과 초안은 저장소 접근 전에 STORAGE_QUOTA_EXCEEDED 로 막는다', async () => {
    const tooBig = 'a'.repeat(MAX_DRAFT_BYTES + 1);
    await expect(saveDraft('2col', tooBig)).resolves.toBe('STORAGE_QUOTA_EXCEEDED');
  });

  it('IndexedDB 가 없는 환경(시크릿 모드 등)에서도 앱을 중단하지 않는다', async () => {
    await expect(saveDraft('2col', '짧은 초안')).resolves.toBe('STORAGE_QUOTA_EXCEEDED');
    await expect(loadDraft()).resolves.toBeNull();
  });
});
