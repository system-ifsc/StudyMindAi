BEGIN IMMEDIATE;
CREATE TABLE account_plans (
  owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL CHECK (plan IN ('free','premium','premium_plus')),
  expires_at TEXT,
  updated_at TEXT NOT NULL
);
ALTER TABLE ai_usage ADD COLUMN request_id TEXT;
CREATE UNIQUE INDEX ai_usage_request_id ON ai_usage(owner,request_id) WHERE request_id IS NOT NULL;
PRAGMA user_version=10;
COMMIT;
