// 0029 (492 5항 · 495 · 503 §2): 24h sweep. Pages Functions는 scheduled() 미지원 → 별도 Cron Worker(workers/sweep)에서 호출.
// Workers Free Subrequests 50 방어: R2 list 1 + D1 liveKey 조회 1 + R2 delete ≤ batch + D1 batch 1 (+ 커서 읽기 1) = batch+4 ≤ 29(batch 25).
import { ORPHAN_TTL_MS, isSweepableOrphan } from './http';
import type { D1Like, R2Like } from './d1-store';

export const SWEEP = { batchLimit: 25, listLimit: 1000, rateKeepMs: 2 * 3_600_000 } as const; // rate 창 최대 1시간 → 2시간 지난 창 삭제

export interface SweepLog { event: 'sweep'; at: number; sweptCount: number; scanned: number; remaining: boolean }

export async function runSweep(db: D1Like, bucket: R2Like, now: number, o: { batchLimit?: number; listLimit?: number; ttlMs?: number } = {}): Promise<SweepLog> {
  const batch = Math.max(1, Math.min(o.batchLimit ?? SWEEP.batchLimit, 30));
  const st = await db.prepare('SELECT r2_cursor FROM sweep_state WHERE id = 1').first<{ r2_cursor: string | null }>();
  // LOW-511-1: R2 cursor는 불투명 토큰이라 앞쪽 삭제 후 위치가 보장되지 않음 → 마지막으로 살펴본 키를 sweep_state.r2_cursor 열에 두고 startAfter로 결정적 재개(열 이름은 마이그레이션 0 유지).
  const after = st?.r2_cursor ?? undefined;
  const page = await bucket.list({ limit: o.listLimit ?? SWEEP.listLimit, startAfter: after });
  const keys = page.objects.map((x) => x.key);
  const live = new Set<string>();
  if (keys.length) {
    // SQLite 바인딩 한도(100) 안에서 1회로 묻기 위해 json_each 사용.
    const r = await db.prepare('SELECT blob_key FROM docs WHERE blob_key IN (SELECT value FROM json_each(?))').bind(JSON.stringify(keys)).all<{ blob_key: string }>();
    for (const x of r.results ?? []) live.add(x.blob_key);
  }
  const victims: string[] = [];
  let lastIdx = page.objects.length - 1;
  for (let i = 0; i < page.objects.length; i++) {
    const ob = page.objects[i];
    if (!isSweepableOrphan(ob.key, live.has(ob.key) ? ob.key : null, ob.uploaded.getTime(), now, o.ttlMs ?? ORPHAN_TTL_MS)) continue;
    if (victims.length === batch) { lastIdx = i - 1; break; } // 상한 도달: 이 객체부터 다음 회차
    victims.push(ob.key);
  }
  let swept = 0;
  for (const k of victims) { try { await bucket.delete(k); swept++; } catch { /* 다음 회차 재시도(멱등) */ } }
  // 재개 키: 상한에 걸렸으면 마지막으로 살펴본 키 다음부터, 페이지를 끝냈으면 truncated일 때만 마지막 키(끝이면 null=처음부터).
  const pageDone = lastIdx === page.objects.length - 1;
  const lastKey = lastIdx >= 0 ? page.objects[lastIdx].key : after ?? null;
  const nextCursor = pageDone && !page.truncated ? null : lastKey;
  await db.batch([
    db.prepare('DELETE FROM rate WHERE window_start < ?').bind(now - SWEEP.rateKeepMs),
    db.prepare('DELETE FROM magic_tokens WHERE expires_at <= ?').bind(now),
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
    db.prepare('INSERT INTO sweep_state (id, r2_cursor) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET r2_cursor = excluded.r2_cursor').bind(nextCursor),
  ]);
  return { event: 'sweep', at: now, sweptCount: swept, scanned: keys.length, remaining: !pageDone || page.truncated };
}
