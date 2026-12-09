import Database from '@tauri-apps/plugin-sql';
import { DEFAULT_STREAM_URL, parseJson } from './format';
import { rewardIconLabel } from './rewardIcons';
import { t } from './i18n.svelte';
import type {
  EventKind,
  RewardInput,
  RewardRow,
  Settings,
  Snapshot,
  StreamInput,
  StreamReward,
  StreamRow,
  TokenType,
  TokenTypeInput,
} from './types';

export const DB_URL = 'sqlite:wot_stream.db';
export const DEFAULT_TOKEN_ICON = '/token-icons/nt.png';
export const DEFAULT_REWARD_ICON = '/token-icons/prise.png';

export const DEFAULT_SETTINGS: Settings = {
  language: 'ua',
  stream_url: DEFAULT_STREAM_URL,
  drops_url: 'https://www.twitch.tv/drops/inventory',
  referral_url: 'https://worldoftanks.eu/referral/08fa2cbbfeae48ff9ed4f114304cfcd3',
  hide_past_streams: false,
  minimize_to_tray: true,
  auto_open_stream: true,
  auto_mark_watched: true,
  autostart: false,
  play_event_sounds: true,
  play_hover_sound: false,
  animations: true,
};

let connection: Promise<Database> | null = null;

export function getDb(): Promise<Database> {
  if (!connection) connection = Database.load(DB_URL);
  return connection;
}

type TokenTypeRow = Omit<TokenType, 'icon'> & { icon: string };
type RewardDbRow = Omit<RewardRow, 'token_icon'> & { token_icon: string };
type SettingRow = { key: string; value: string };
type EventRow = { stream_id: number; kind: EventKind };
type StreamRewardRow = Omit<StreamReward, 'icon'> & { icon: string };

function settingsFromRows(rows: SettingRow[]): Settings {
  const result = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  for (const row of rows) {
    const fallback = result[row.key];
    result[row.key] = parseJson(row.value, fallback);
  }
  return result as unknown as Settings;
}

export async function loadSnapshot(): Promise<Snapshot> {
  const db = await getDb();
  const [
    tokenRows,
    rewardRows,
    streamRows,
    streamRewardRows,
    settingRows,
    eventRows,
    milestoneEventRows,
    dailyOpenEventRows,
  ] = await Promise.all([
    db.select<TokenTypeRow[]>('SELECT * FROM token_types ORDER BY sort_order, id'),
    db.select<RewardDbRow[]>(
      `SELECT r.id, r.token_type_id, r.name, r.cost, r.icon, r.expires_at, r.sort_order,
              tt.name AS token_name, tt.icon AS token_icon,
              COALESCE((
                SELECT SUM(sr.amount)
                FROM stream_rewards sr
                JOIN watched_streams w ON w.stream_id = sr.stream_id
                WHERE sr.kind = 'tokens'
                  AND sr.token_type_id = r.token_type_id
                  AND w.watched_minutes >= sr.watch_minutes
              ), 0) AS collected
       FROM rewards r
       JOIN token_types tt ON tt.id = r.token_type_id
       ORDER BY tt.sort_order, r.cost DESC, r.id`,
    ),
    db.select<Omit<StreamRow, 'rewards'>[]>(
      `SELECT s.id, s.starts_at, s.ends_at, s.watch_minutes, s.custom_url, s.note, s.participant_urls,
              CASE
                WHEN w.stream_id IS NULL THEN 0
                WHEN w.source = 'manual' THEN 1
                WHEN COALESCE(w.watched_minutes, 0) > 0 THEN 1
                ELSE 0
              END AS watched,
              COALESCE(w.watched_minutes, 0) AS watched_minutes,
              w.source AS watched_source,
              w.viewing_started_ms AS viewing_started_ms,
              w.last_tick_ms AS last_tick_ms
       FROM streams s
       LEFT JOIN watched_streams w ON w.stream_id = s.id
       ORDER BY s.starts_at`,
    ),
    db.select<StreamRewardRow[]>(
      'SELECT * FROM stream_rewards ORDER BY stream_id, watch_minutes, sort_order, id',
    ),
    db.select<SettingRow[]>('SELECT key, value FROM settings'),
    db.select<EventRow[]>('SELECT stream_id, kind FROM stream_events'),
    db.select<{ stream_id: number; milestone_id: number }[]>(
      'SELECT stream_id, milestone_id FROM stream_milestone_events',
    ),
    db.select<{ stream_id: number; day: string }[]>(
      'SELECT stream_id, day FROM stream_daily_open_events',
    ),
  ]);

  const rewardsByStream = new Map<number, StreamReward[]>();
  for (const reward of streamRewardRows) {
    const list = rewardsByStream.get(reward.stream_id) ?? [];
    list.push(reward);
    rewardsByStream.set(reward.stream_id, list);
  }

  return {
    tokenTypes: tokenRows,
    rewards: rewardRows.map((row) => ({
      ...row,
      unlocked: Number(row.collected) >= Number(row.cost),
    })),
    streams: streamRows.map((row) => ({
      ...row,
      watched: Boolean(row.watched),
      rewards: rewardsByStream.get(row.id) ?? [],
    })),
    settings: settingsFromRows(settingRows),
    events: eventRows,
    milestoneEvents: milestoneEventRows,
    dailyOpenEvents: dailyOpenEventRows,
  };
}

export async function saveStream(input: StreamInput): Promise<number> {
  const db = await getDb();
  const guardUniqueStart = <T>(query: Promise<T>): Promise<T> =>
    query.catch((err) => {
      if (/UNIQUE constraint failed:\s*streams\.starts_at/i.test(String(err))) {
        throw new Error(t('Стрим на цей час уже є.'));
      }
      throw err;
    });

  // Усі жетони й нагороди — однакові віхи (stream_rewards) з власним часом перегляду.
  const milestones = input.rewards.flatMap((reward, index) => {
    const kind = reward.kind === 'tokens' ? 'tokens' : 'reward';
    const name =
      kind === 'tokens'
        ? 'Жетони'
        : reward.name.trim() || rewardIconLabel(reward.icon) || 'Нагорода';
    return [
      {
        id: reward.id,
        kind,
        name,
        amount: kind === 'tokens' ? Math.max(1, Number(reward.amount) || 1) : 0,
        watch_minutes: Math.max(1, Number(reward.watch_minutes) || 1),
        icon: reward.icon || (kind === 'tokens' ? DEFAULT_TOKEN_ICON : DEFAULT_REWARD_ICON),
        token_type_id: kind === 'tokens' ? (reward.token_type_id ?? null) : null,
        sort_order: reward.sort_order ?? index * 10 + 10,
      },
    ];
  });
  // streams.watch_minutes — лише повна тривалість (найпізніша віха); для стриму без віх — запасне значення.
  const duration = milestones.length ? Math.max(...milestones.map((m) => m.watch_minutes)) : 180;

  let id = input.id;
  if (id) {
    await guardUniqueStart(
      db.execute(
        `UPDATE streams
         SET starts_at = $1, ends_at = $2, watch_minutes = $3, custom_url = $4, note = $5,
             participant_urls = $6
         WHERE id = $7`,
        [input.starts_at, input.ends_at ?? null, duration, input.custom_url, input.note, input.participant_urls ?? '', id],
      ),
    );
  } else {
    const result = await guardUniqueStart(
      db.execute(
        `INSERT INTO streams (starts_at, ends_at, watch_minutes, custom_url, note, participant_urls)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [input.starts_at, input.ends_at ?? null, duration, input.custom_url, input.note, input.participant_urls ?? ''],
      ),
    );
    id = result.lastInsertId ?? 0;
  }
  if (!id) throw new Error('не вдалося отримати id стриму');

  // Віхи оновлюємо «на місці» (а не видаляємо всі), щоб не губити події сповіщень (ON DELETE CASCADE).
  const existing = await db.select<{ id: number }[]>(
    'SELECT id FROM stream_rewards WHERE stream_id = $1',
    [id],
  );
  const existingIds = new Set(existing.map((row) => row.id));
  const kept = new Set<number>();
  for (const m of milestones) {
    if (m.id && existingIds.has(m.id)) {
      kept.add(m.id);
      await db.execute(
        `UPDATE stream_rewards
         SET kind = $1, name = $2, watch_minutes = $3, amount = $4, icon = $5,
             token_type_id = $6, sort_order = $7
         WHERE id = $8`,
        [m.kind, m.name, m.watch_minutes, m.amount, m.icon, m.token_type_id, m.sort_order, m.id],
      );
    } else {
      await db.execute(
        `INSERT INTO stream_rewards
           (stream_id, kind, name, watch_minutes, amount, icon, token_type_id, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [id, m.kind, m.name, m.watch_minutes, m.amount, m.icon, m.token_type_id, m.sort_order],
      );
    }
  }
  for (const oldId of existingIds) {
    if (!kept.has(oldId)) await db.execute('DELETE FROM stream_rewards WHERE id = $1', [oldId]);
  }

  return id;
}

export async function deleteStream(id: number): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM streams WHERE id = $1', [id]);
}

export async function setWatched(
  id: number,
  watched: boolean,
  source = 'manual',
  watchedMinutes = 0,
): Promise<void> {
  const db = await getDb();
  if (watched) {
    await db.execute(
      `INSERT INTO watched_streams (stream_id, source, watched_minutes)
       VALUES ($1, $2, $3)
       ON CONFLICT(stream_id) DO UPDATE SET
         source = excluded.source,
         watched_minutes = excluded.watched_minutes,
         viewing_started_ms = NULL,
         last_tick_ms = NULL`,
      [id, source, Math.max(0, watchedMinutes)],
    );
  } else {
    await db.execute('DELETE FROM watched_streams WHERE stream_id = $1', [id]);
    // Повний скид: без цього стрим не відкриється повторно й не пришле сповіщення про завершення.
    await db.execute('DELETE FROM stream_milestone_events WHERE stream_id = $1', [id]);
    await db.execute('DELETE FROM stream_events WHERE stream_id = $1', [id]);
    await db.execute('DELETE FROM stream_daily_open_events WHERE stream_id = $1', [id]);
  }
}

export async function recordEvent(id: number, kind: EventKind): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT OR IGNORE INTO stream_events (stream_id, kind) VALUES ($1, $2)`,
    [id, kind],
  );
}

export async function recordMilestoneEvent(streamId: number, milestoneId: number): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT OR IGNORE INTO stream_milestone_events (stream_id, milestone_id) VALUES ($1, $2)`,
    [streamId, milestoneId],
  );
}

export async function recordDailyOpen(streamId: number, day: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT OR IGNORE INTO stream_daily_open_events (stream_id, day) VALUES ($1, $2)`,
    [streamId, day],
  );
}

export async function startViewingSession(streamId: number): Promise<void> {
  const db = await getDb();
  const now = Date.now();
  await db.execute(
    `INSERT INTO watched_streams (stream_id, source, watched_minutes, viewing_started_ms, last_tick_ms)
     VALUES ($1, 'auto', 0, $2, $2)
     ON CONFLICT(stream_id) DO UPDATE SET
       viewing_started_ms = excluded.viewing_started_ms,
       last_tick_ms = excluded.last_tick_ms`,
    [streamId, now],
  );
}

export async function tickViewingSession(streamId: number): Promise<number> {
  const db = await getDb();
  const rows = await db.select<
    { watched_minutes: number; viewing_started_ms: number | null; last_tick_ms: number | null }[]
  >('SELECT watched_minutes, viewing_started_ms, last_tick_ms FROM watched_streams WHERE stream_id = $1', [streamId]);
  const row = rows[0];
  if (!row || !row.viewing_started_ms || !row.last_tick_ms) return 0;

  const now = Date.now();
  if (now - row.last_tick_ms > 180_000) {
    await db.execute(
      `UPDATE watched_streams
       SET viewing_started_ms = NULL, last_tick_ms = NULL
       WHERE stream_id = $1`,
      [streamId],
    );
    return 0;
  }

  const delta = now - row.last_tick_ms;
  const addMinutes = Math.floor(delta / 60_000);
  if (addMinutes > 0) {
    await db.execute(
      `UPDATE watched_streams
       SET watched_minutes = watched_minutes + $1,
           last_tick_ms = $2
       WHERE stream_id = $3`,
      [addMinutes, row.last_tick_ms + addMinutes * 60_000, streamId],
    );
  }
  return addMinutes;
}

export async function stopViewingSession(streamId: number): Promise<number> {
  const db = await getDb();
  const rows = await db.select<
    { watched_minutes: number; viewing_started_ms: number | null; last_tick_ms: number | null }[]
  >('SELECT watched_minutes, viewing_started_ms, last_tick_ms FROM watched_streams WHERE stream_id = $1', [streamId]);
  const row = rows[0];
  if (!row || !row.viewing_started_ms || !row.last_tick_ms) return 0;

  const now = Date.now();
  let addMinutes = 0;
  if (now - row.last_tick_ms <= 180_000) {
    addMinutes = Math.floor((now - row.last_tick_ms) / 60_000);
  }
  await db.execute(
    `UPDATE watched_streams
     SET watched_minutes = watched_minutes + $1,
         viewing_started_ms = NULL,
         last_tick_ms = NULL
     WHERE stream_id = $2`,
    [addMinutes, streamId],
  );
  return addMinutes;
}

export async function recoverViewingSessions(streamIds: number[]): Promise<void> {
  for (const streamId of streamIds) {
    await stopViewingSession(streamId);
  }
}

export async function saveTokenType(input: TokenTypeInput): Promise<number> {
  const db = await getDb();
  if (input.id) {
    await db.execute(
      `UPDATE token_types SET name = $1, icon = $2, sort_order = $3
       WHERE id = $4`,
      [input.name, input.icon, input.sort_order, input.id],
    );
    return input.id;
  }
  const result = await db.execute(
    `INSERT INTO token_types (name, icon, sort_order)
     VALUES ($1, $2, $3)`,
    [input.name, input.icon, input.sort_order],
  );
  return result.lastInsertId ?? 0;
}

export async function deleteTokenType(id: number): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM token_types WHERE id = $1', [id]);
}

export async function saveReward(input: RewardInput): Promise<number> {
  const db = await getDb();
  const icon = input.icon || DEFAULT_REWARD_ICON;
  const expiresAt = input.expires_at?.trim() || null;
  if (input.id) {
    await db.execute(
      `UPDATE rewards SET token_type_id = $1, name = $2, cost = $3, icon = $4, expires_at = $5, sort_order = $6
       WHERE id = $7`,
      [input.token_type_id, input.name, input.cost, icon, expiresAt, input.sort_order, input.id],
    );
    return input.id;
  }
  const result = await db.execute(
    `INSERT INTO rewards (token_type_id, name, cost, icon, url, expires_at, sort_order)
     VALUES ($1, $2, $3, $4, NULL, $5, $6)`,
    [input.token_type_id, input.name, input.cost, icon, expiresAt, input.sort_order],
  );
  return result.lastInsertId ?? 0;
}

export async function deleteReward(id: number): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM rewards WHERE id = $1', [id]);
}

/** Консистентний бекап через SQLite VACUUM INTO (працює на живій базі). */
export async function backupDatabase(path: string): Promise<void> {
  const db = await getDb();
  await db.execute('VACUUM INTO $1', [path]);
}

export async function setSetting(key: keyof Settings, value: unknown): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO settings (key, value) VALUES ($1, $2)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, JSON.stringify(value)],
  );
}


