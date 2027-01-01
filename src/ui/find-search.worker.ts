// 0144: 찾기 정규식을 메인 스레드 밖에서 먼저 돌려 보는 워커. 결과 개수만 돌려준다(본문 반송 0).
import { findMatches } from './find-replace';

self.onmessage = (ev: MessageEvent) => {
  const d = ev.data as { id: number; text: string; query: string; caseSensitive: boolean; scope: { start: number; end: number } | null };
  const r = findMatches(d.text, d.query, { regex: true, caseSensitive: d.caseSensitive, scope: d.scope });
  (self as unknown as { postMessage(m: unknown): void }).postMessage({ id: d.id, ok: r.ok, count: r.ok ? r.matches.length : 0 });
};
