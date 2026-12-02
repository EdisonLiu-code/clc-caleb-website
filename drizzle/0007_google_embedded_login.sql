CREATE TABLE IF NOT EXISTS google_embedded_login (
  code TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS google_embedded_login_expiration ON google_embedded_login(expires_at);
