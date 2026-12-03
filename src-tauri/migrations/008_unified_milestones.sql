-- Єдина модель: усі жетони й нагороди — звичайні віхи в stream_rewards (kind 'tokens' / 'reward').
-- «Основні жетони» (stream_tokens + streams.watch_minutes + stream_main_events) переносяться в віхи.
-- Старі таблиці stream_tokens та stream_main_events лишаються в базі, але більше не використовуються.

ALTER TABLE stream_rewards ADD COLUMN token_type_id INTEGER REFERENCES token_types(id) ON DELETE SET NULL;

-- Існуючі жетонні віхи прив'язуємо до типу жетона їхнього стриму.
UPDATE stream_rewards
SET token_type_id = (
  SELECT st.token_type_id FROM stream_tokens st
  WHERE st.stream_id = stream_rewards.stream_id
  ORDER BY st.token_type_id LIMIT 1
)
WHERE kind = 'tokens';

-- Основні жетони -> звичайна віха kind='tokens' на watch_minutes стриму (sort_order 0 — мітка міграції).
INSERT INTO stream_rewards (stream_id, name, watch_minutes, icon, sort_order, kind, amount, token_type_id)
SELECT st.stream_id, 'Жетони', s.watch_minutes, '/token-icons/nt.png', 0, 'tokens', st.amount, st.token_type_id
FROM stream_tokens st
JOIN streams s ON s.id = st.stream_id
WHERE st.amount > 0;

-- Події «основних жетонів» -> події віх (щоб нічого не сповіщалось повторно).
INSERT OR IGNORE INTO stream_milestone_events (stream_id, milestone_id)
SELECT me.stream_id, sr.id
FROM stream_main_events me
JOIN stream_rewards sr
  ON sr.stream_id = me.stream_id AND sr.kind = 'tokens' AND sr.sort_order = 0 AND sr.name = 'Жетони';

-- streams.watch_minutes тепер лише «повна тривалість» = найпізніша віха.
UPDATE streams
SET watch_minutes = COALESCE(
  (SELECT MAX(sr.watch_minutes) FROM stream_rewards sr WHERE sr.stream_id = streams.id),
  watch_minutes
);
