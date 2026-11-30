CREATE TABLE IF NOT EXISTS token_types (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'coin',
  color TEXT NOT NULL DEFAULT '#e8b84b',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS rewards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_type_id INTEGER NOT NULL REFERENCES token_types(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  cost INTEGER NOT NULL CHECK (cost > 0),
  url TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS streams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  starts_at TEXT NOT NULL UNIQUE,
  watch_minutes INTEGER NOT NULL DEFAULT 180 CHECK (watch_minutes > 0),
  custom_url TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS stream_tokens (
  stream_id INTEGER NOT NULL REFERENCES streams(id) ON DELETE CASCADE,
  token_type_id INTEGER NOT NULL REFERENCES token_types(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL DEFAULT 0 CHECK (amount >= 0),
  PRIMARY KEY (stream_id, token_type_id)
);

CREATE TABLE IF NOT EXISTS watched_streams (
  stream_id INTEGER PRIMARY KEY REFERENCES streams(id) ON DELETE CASCADE,
  watched_at TEXT NOT NULL DEFAULT (datetime('now')),
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'auto'))
);

CREATE TABLE IF NOT EXISTS stream_events (
  stream_id INTEGER NOT NULL REFERENCES streams(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('opened', 'completed_notified')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (stream_id, kind)
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_streams_starts_at ON streams(starts_at);
CREATE INDEX IF NOT EXISTS idx_rewards_type_cost ON rewards(token_type_id, cost);

INSERT OR IGNORE INTO token_types (id, name, icon, color, sort_order) VALUES
  (1, 'Стандартный жетон', 'coin', '#e8b84b', 10),
  (2, 'Премиум жетон', 'gem', '#7dd3fc', 20),
  (3, 'Событийный жетон', 'bolt', '#c084fc', 30);

INSERT OR IGNORE INTO rewards (token_type_id, name, cost, url, sort_order) VALUES
  (1, 'VI Т-34-85М', 45, NULL, 10),
  (2, 'Камуфляж за дропы', 12, NULL, 20),
  (3, 'Эмблема события', 5, NULL, 30);

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('stream_url', '"https://www.twitch.tv/worldoftanks"'),
  ('drops_url', '"https://www.twitch.tv/drops/inventory"'),
  ('referral_url', '"https://worldoftanks.eu/referral/08fa2cbbfeae48ff9ed4f114304cfcd3"'),
  ('author_name', '"MeTkuu_apTaBog"'),
  ('hide_past_streams', 'false'),
  ('minimize_to_tray', 'true'),
  ('auto_open_stream', 'true'),
  ('auto_mark_watched', 'true'),
  ('play_event_sounds', 'true'),
  ('play_hover_sound', 'false');
