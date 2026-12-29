// 0029: 별도 Cron Worker 엔트리(503 옵션 A). fetch()는 404 고정(공개 엔드포인트 0), scheduled()만 실행.
import { runSweep } from './sweep';
import type { D1Like, R2Like } from './d1-store';

export interface SweepEnv { SYNC_DB: D1Like; SYNC_BLOBS: R2Like; SWEEP_BATCH_LIMIT?: string; ORPHAN_TTL_HOURS?: string }

export default {
  async fetch(): Promise<Response> { return new Response('not found', { status: 404 }); },
  async scheduled(_c: unknown, env: SweepEnv, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<void> {
    const batchLimit = Number(env.SWEEP_BATCH_LIMIT ?? 25);
    const ttlH = Number(env.ORPHAN_TTL_HOURS ?? 24);
    ctx.waitUntil(runSweep(env.SYNC_DB, env.SYNC_BLOBS, Date.now(), {
      batchLimit: Number.isInteger(batchLimit) ? batchLimit : 25,
      ttlMs: Number.isFinite(ttlH) && ttlH >= 24 ? ttlH * 3_600_000 : undefined, // 24h 미만 금지(진행 중 PUT 보호)
    }).then((log) => console.warn(JSON.stringify(log)), () => console.warn(JSON.stringify({ event: 'sweep_failed', at: Date.now() }))));
  },
};
