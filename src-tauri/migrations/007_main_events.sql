CREATE TABLE IF NOT EXISTS stream_main_events (
  stream_id INTEGER PRIMARY KEY REFERENCES streams(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
