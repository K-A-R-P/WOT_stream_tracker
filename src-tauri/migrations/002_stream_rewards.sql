CREATE TABLE IF NOT EXISTS stream_rewards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stream_id INTEGER NOT NULL REFERENCES streams(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  watch_minutes INTEGER NOT NULL CHECK (watch_minutes > 0),
  icon TEXT NOT NULL DEFAULT '/token-icons/prise.png',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_stream_rewards_stream
  ON stream_rewards(stream_id, watch_minutes);

UPDATE token_types
SET name = 'Стандартний жетон', icon = '/token-icons/nt.png', color = '#e8b84b'
WHERE id = 1;

UPDATE token_types
SET name = 'Святковий жетон', icon = '/token-icons/festive_token.png', color = '#ff8f6b'
WHERE id = 2;

UPDATE token_types
SET name = 'Жахи WOT', icon = '/token-icons/pumpkin_tokens.png', color = '#ff9b42'
WHERE id = 3;

-- Старые названия SVG-иконок больше не используются.
UPDATE token_types
SET icon = '/token-icons/nt.png'
WHERE icon NOT LIKE '/%' AND icon NOT LIKE 'data:%';
