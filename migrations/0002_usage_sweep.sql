-- 0029 (492 3·5항): R2 Class A 월 카운터 · sweep 커서 · 만료 정리용 인덱스.
CREATE TABLE IF NOT EXISTS usage_month (
  month TEXT PRIMARY KEY,
  class_a INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sweep_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  r2_cursor TEXT
);
CREATE INDEX IF NOT EXISTS docs_blob_key ON docs (blob_key);
CREATE INDEX IF NOT EXISTS magic_tokens_exp ON magic_tokens (expires_at);
CREATE INDEX IF NOT EXISTS sessions_exp ON sessions (expires_at);
CREATE INDEX IF NOT EXISTS rate_window ON rate (window_start);
