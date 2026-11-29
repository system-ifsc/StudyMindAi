CREATE TABLE academic_candidates(owner TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL,expires_at TEXT NOT NULL,PRIMARY KEY(owner,id));
CREATE TABLE academic_leases(lock_key TEXT PRIMARY KEY,expires_at TEXT NOT NULL);
PRAGMA user_version=4;
