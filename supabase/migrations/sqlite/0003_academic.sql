CREATE TABLE IF NOT EXISTS academic_documents (id TEXT PRIMARY KEY, identity_key TEXT NOT NULL, source_url TEXT NOT NULL, expires_at TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(identity_key,source_url));
CREATE INDEX IF NOT EXISTS academic_documents_identity ON academic_documents(identity_key,expires_at);
PRAGMA user_version=3;
