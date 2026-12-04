CREATE TABLE IF NOT EXISTS sync_meta (id INTEGER PRIMARY KEY CHECK(id=1), owner TEXT NOT NULL, expected_rows INTEGER NOT NULL, ready INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sync_counters (scope TEXT NOT NULL, counter_key TEXT NOT NULL, seconds REAL NOT NULL, plays INTEGER NOT NULL, metadata TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(scope,counter_key));
CREATE INDEX IF NOT EXISTS sync_counters_revision ON sync_counters(revision);
