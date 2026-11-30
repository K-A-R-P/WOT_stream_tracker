ALTER TABLE watched_streams
ADD COLUMN watched_minutes INTEGER NOT NULL DEFAULT 0;

ALTER TABLE rewards
ADD COLUMN expires_at TEXT;

ALTER TABLE streams
ADD COLUMN ends_at TEXT;

CREATE TABLE IF NOT EXISTS stream_milestone_events (
  stream_id INTEGER NOT NULL REFERENCES streams(id) ON DELETE CASCADE,
  milestone_id INTEGER NOT NULL REFERENCES stream_rewards(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (stream_id, milestone_id)
);

CREATE TABLE IF NOT EXISTS stream_daily_open_events (
  stream_id INTEGER NOT NULL REFERENCES streams(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (stream_id, day)
);

INSERT OR IGNORE INTO settings (key, value) VALUES ('autostart', 'false');
