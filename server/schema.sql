-- دخول الجوال للحسابات المرتبطة ببريد. لا تُخزَّن هنا كلمات مرور ولا أرقام صريحة.
CREATE TABLE IF NOT EXISTS phone_links (
  phone_hash TEXT PRIMARY KEY,
  uid        TEXT NOT NULL,
  email      TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket   TEXT PRIMARY KEY,
  hits     INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_limits_reset ON rate_limits (reset_at);
