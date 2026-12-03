BEGIN IMMEDIATE;
ALTER TABLE users ADD COLUMN banned_until TEXT;
-- Existing creation dates were not stored; keep them unknown rather than invent dates.
ALTER TABLE users ADD COLUMN created_at TEXT;
CREATE TABLE user_presence (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last_seen TEXT NOT NULL
);
CREATE INDEX user_presence_seen ON user_presence(last_seen);
CREATE TABLE admin_audit (
  id TEXT PRIMARY KEY,
  actor TEXT NOT NULL,
  target TEXT,
  action TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX admin_audit_created ON admin_audit(created_at);
PRAGMA user_version=9;
COMMIT;
