BEGIN IMMEDIATE;
-- Existing accounts retain access. New signups explicitly start unconfirmed.
ALTER TABLE users ADD COLUMN email_confirmed INTEGER NOT NULL DEFAULT 1 CHECK(email_confirmed IN (0,1));
CREATE TABLE auth_email_tokens (
  token_hash TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK(purpose IN ('confirm','reset')),
  expires_at INTEGER NOT NULL
);
CREATE INDEX auth_email_tokens_owner ON auth_email_tokens(owner, purpose);
PRAGMA user_version=7;
COMMIT;
