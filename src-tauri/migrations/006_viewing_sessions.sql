ALTER TABLE watched_streams
ADD COLUMN viewing_started_ms INTEGER;

ALTER TABLE watched_streams
ADD COLUMN last_tick_ms INTEGER;
