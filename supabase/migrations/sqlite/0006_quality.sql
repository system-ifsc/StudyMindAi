BEGIN IMMEDIATE;
-- Add indexes without changing or deleting existing study/account data.
CREATE INDEX records_list_order ON records(owner,table_name);
CREATE INDEX records_conversation ON records(owner,table_name,json_extract(data,'$.conversation_id'));
CREATE INDEX records_message ON records(owner,table_name,json_extract(data,'$.message_id'));
CREATE INDEX records_subject ON records(owner,table_name,json_extract(data,'$.subject_id'));
CREATE INDEX records_task ON records(owner,table_name,json_extract(data,'$.task_id'));
CREATE INDEX records_material ON records(owner,table_name,json_extract(data,'$.material_id'));
CREATE INDEX sessions_expiry ON sessions(expires);
CREATE INDEX sessions_owner ON sessions(owner);
CREATE INDEX attempts_expiry ON attempts(at);
-- Temporary media stays on disk; transcripts/cache are private and expire.
CREATE TABLE media_uploads (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL, name TEXT NOT NULL, total INTEGER NOT NULL,
 received INTEGER NOT NULL DEFAULT 0, expires INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'uploading',
 stage TEXT NOT NULL DEFAULT '', error TEXT, result TEXT, completed_parts INTEGER NOT NULL DEFAULT 0,
 duration REAL NOT NULL DEFAULT 0
);
CREATE INDEX media_upload_owner ON media_uploads(owner,expires);
CREATE TABLE transcription_cache (
 owner TEXT NOT NULL, fingerprint TEXT NOT NULL, transcript TEXT NOT NULL, expires INTEGER NOT NULL,
 PRIMARY KEY(owner,fingerprint)
);
CREATE TABLE media_usage (owner TEXT NOT NULL, at INTEGER NOT NULL, seconds INTEGER NOT NULL);
CREATE INDEX media_usage_owner ON media_usage(owner,at);
PRAGMA user_version=6;
COMMIT;
