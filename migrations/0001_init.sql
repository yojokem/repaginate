-- 0029: phase1.ts D1_SCHEMA와 동일(테스트가 일치 검사). 이메일·토큰·세션은 HMAC만, 본문 컬럼 없음.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email_hmac TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS magic_tokens (
  token_hmac TEXT PRIMARY KEY,
  email_hmac TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  sid_hmac TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS docs (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ver INTEGER NOT NULL,
  blob_key TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE TABLE IF NOT EXISTS rate (
  key_hmac TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (key_hmac, window_start)
);
