/** Пакет обміну нагородами, типами жетонів і стримами. Без жодного прогресу. */
import {
  DEFAULT_REWARD_ICON,
  DEFAULT_TOKEN_ICON,
  saveReward,
  saveStream,
  saveTokenType,
} from './db';
import { parseLocal } from './format';
import type { Snapshot, StreamInput, StreamReward, StreamRow, TokenType } from './types';
import { t } from './i18n.svelte';

export const PACK_FORMAT = 'wot-stream-pack';
export const PACK_VERSION = 1;

export interface PackTokenType {
  name: string;
  icon: string;
  sortOrder: number;
}
export interface PackReward {
  name: string;
  cost: number;
  tokenType: string;
  icon: string;
  expiresAt: string | null;
}
export interface PackMilestone {
  kind: 'tokens' | 'reward';
  watchMinutes: number;
  amount: number;
  name: string;
  tokenType: string | null;
  icon: string;
}
export interface PackStream {
  startsAt: string;
  endsAt: string | null;
  watchMinutes: number;
  url: string | null;
  note: string | null;
  participants: string[];
  milestones: PackMilestone[];
}
export interface Pack {
  format: typeof PACK_FORMAT;
  version: typeof PACK_VERSION;
  exportedAt: string;
  tokenTypes: PackTokenType[];
  rewards: PackReward[];
  streams: PackStream[];
}

export interface ExportOptions {
  tokenTypes: boolean;
  rewards: boolean;
  streams: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');
const nameKey = (value: string) => value.trim().toLocaleLowerCase('uk-UA');

function localToIso(local: string): string | null {
  const ms = parseLocal(local);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  const offset = -d.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00${sign}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`;
}

function isoToLocal(value: string): string | null {
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return null;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function streamFinish(stream: StreamRow): number {
  const start = parseLocal(stream.starts_at);
  if (!Number.isFinite(start)) return 0;
  const explicit = stream.ends_at ? parseLocal(stream.ends_at) : Number.NaN;
  if (Number.isFinite(explicit)) return explicit;
  const milestoneMinutes = stream.rewards.reduce((max, r) => Math.max(max, r.watch_minutes || 0), 0);
  return start + Math.max(stream.watch_minutes || 0, milestoneMinutes) * 60_000;
}

export function buildPack(snapshot: Snapshot, options: ExportOptions): Pack {
  const tokenById = new Map(snapshot.tokenTypes.map((type) => [type.id, type]));
  const wanted = new Map<string, PackTokenType>();

  const includeType = (type: TokenType | undefined) => {
    if (!type || wanted.has(nameKey(type.name))) return;
    wanted.set(nameKey(type.name), {
      name: type.name.trim(),
      icon: type.icon || DEFAULT_TOKEN_ICON,
      sortOrder: type.sort_order,
    });
  };

  if (options.tokenTypes) snapshot.tokenTypes.forEach(includeType);

  const rewards: PackReward[] = [];
  if (options.rewards) {
    for (const reward of snapshot.rewards) {
      const type = tokenById.get(reward.token_type_id);
      if (!type) continue;
      includeType(type);
      rewards.push({
        name: reward.name.trim(),
        cost: Math.max(1, Number(reward.cost) || 1),
        tokenType: type.name.trim(),
        icon: reward.icon || DEFAULT_REWARD_ICON,
        expiresAt: reward.expires_at ? localToIso(reward.expires_at) : null,
      });
    }
  }

  const streams: PackStream[] = [];
  if (options.streams) {
    const now = Date.now();
    for (const stream of snapshot.streams) {
      if (streamFinish(stream) < now) continue;
      const milestones: PackMilestone[] = stream.rewards
        .slice()
        .sort((a, b) => a.watch_minutes - b.watch_minutes || a.sort_order - b.sort_order)
        .map((reward) => {
          const type = reward.kind === 'tokens' ? tokenById.get(reward.token_type_id ?? -1) : undefined;
          if (type) includeType(type);
          return {
            kind: reward.kind === 'tokens' ? 'tokens' : 'reward',
            watchMinutes: Math.max(1, Number(reward.watch_minutes) || 1),
            amount: reward.kind === 'tokens' ? Math.max(1, Number(reward.amount) || 1) : 0,
            name: (reward.kind === 'tokens' ? 'Жетони' : reward.name).trim() || 'Нагорода',
            tokenType: type?.name.trim() ?? null,
            icon: reward.icon || (reward.kind === 'tokens' ? DEFAULT_TOKEN_ICON : DEFAULT_REWARD_ICON),
          };
        });
      streams.push({
        startsAt: localToIso(stream.starts_at) ?? '',
        endsAt: stream.ends_at ? localToIso(stream.ends_at) : null,
        watchMinutes: Math.max(1, Number(stream.watch_minutes) || 1),
        url: stream.custom_url || null,
        note: stream.note || null,
        participants: (stream.participant_urls ?? '')
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean),
        milestones,
      });
    }
  }

  return {
    format: PACK_FORMAT,
    version: PACK_VERSION,
    exportedAt: new Date().toISOString(),
    tokenTypes: [...wanted.values()],
    rewards,
    streams,
  };
}

const LIMITS = {
  fileChars: 5_000_000,
  nameChars: 120,
  noteChars: 500,
  urlChars: 2000,
  iconChars: 500_000,
  tokenTypes: 50,
  rewards: 200,
  streams: 500,
  milestones: 50,
  cost: 100_000,
  minutes: 100_000,
  amount: 100_000,
};

const isoWithZone = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})$/;
const iconPath = /^\/(token-icons|reward-icons)\/[A-Za-z0-9._-]+$/;

function validIcon(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > LIMITS.iconChars) return false;
  if (value.startsWith('data:image/png;base64,')) return true;
  return iconPath.test(value);
}

function validText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

function validNullableText(value: unknown, max: number): string | null {
  if (value === null || value === undefined || value === '') return null;
  return validText(value, max) ? (value as string) : null;
}

function validInt(value: unknown, max: number): value is number {
  return Number.isInteger(value) && (value as number) > 0 && (value as number) <= max;
}

function validUrl(value: unknown): string | null {
  const text = validNullableText(value, LIMITS.urlChars);
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === 'http:' || url.protocol === 'https:' ? text : null;
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export interface ParsedPack {
  pack: Pack;
  warnings: string[];
}

export function parsePack(text: string): ParsedPack {
  if (text.length > LIMITS.fileChars) throw new Error(t('Файл занадто великий (макс. 5 МБ).'));
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error(t('Це не коректний JSON.'));
  }
  const root = asRecord(raw);
  if (!root || root.format !== PACK_FORMAT || root.version !== PACK_VERSION) {
    throw new Error(t('Невідомий формат або версія пакета.'));
  }

  const warnings: string[] = [];
  const drop = (what: string, reason: string) => warnings.push(`${what}: ${reason}`);

  const tokenTypes: PackTokenType[] = [];
  const seenTypes = new Set<string>();
  const rawTypes = Array.isArray(root.tokenTypes) ? root.tokenTypes : [];
  if (rawTypes.length > LIMITS.tokenTypes) throw new Error(t('Занадто багато типів жетонів у файлі.'));
  for (const entry of rawTypes) {
    const row = asRecord(entry);
    const name = row && validText(row.name, LIMITS.nameChars) ? row.name.trim() : '';
    if (!row || !name) {
      drop(t('тип жетона'), t('некоректна назва'));
      continue;
    }
    const key = nameKey(name);
    if (seenTypes.has(key)) {
      drop(`${t('тип')} «${name}»`, t('дубль у файлі'));
      continue;
    }
    if (!validIcon(row.icon)) {
      drop(`${t('тип')} «${name}»`, t('недозволена іконка'));
      continue;
    }
    seenTypes.add(key);
    tokenTypes.push({
      name,
      icon: row.icon,
      sortOrder: Number.isInteger(row.sortOrder) ? Math.max(0, row.sortOrder as number) : tokenTypes.length * 10 + 10,
    });
  }

  const rewards: PackReward[] = [];
  const rawRewards = Array.isArray(root.rewards) ? root.rewards : [];
  if (rawRewards.length > LIMITS.rewards) throw new Error(t('Занадто багато нагород у файлі.'));
  for (const entry of rawRewards) {
    const row = asRecord(entry);
    const name = row && validText(row.name, LIMITS.nameChars) ? row.name.trim() : '';
    const type = row && validText(row.tokenType, LIMITS.nameChars) ? row.tokenType.trim() : '';
    if (!row || !name || !seenTypes.has(nameKey(type))) {
      drop(`${t('нагорода')} «${name || t('без назви')}»`, t('некоректна назва або відсутній тип жетона'));
      continue;
    }
    if (!validInt(row.cost, LIMITS.cost) || !validIcon(row.icon)) {
      drop(`${t('нагорода')} «${name}»`, t('некоректна вартість або іконка'));
      continue;
    }
    const expiresAt = validNullableText(row.expiresAt, 40);
    rewards.push({
      name,
      cost: row.cost,
      tokenType: type,
      icon: row.icon,
      expiresAt: expiresAt && isoWithZone.test(expiresAt) ? expiresAt : null,
    });
  }

  const streams: PackStream[] = [];
  const rawStreams = Array.isArray(root.streams) ? root.streams : [];
  if (rawStreams.length > LIMITS.streams) throw new Error(t('Занадто багато стримів у файлі.'));
  for (const entry of rawStreams) {
    const row = asRecord(entry);
    if (!row || typeof row.startsAt !== 'string' || !isoWithZone.test(row.startsAt)) {
      drop(t('стрим'), t('некоректний час початку'));
      continue;
    }
    const startLocal = isoToLocal(row.startsAt);
    if (!startLocal) {
      drop(t('стрим'), t('не вдалося перевести час початку'));
      continue;
    }
    const endsAt = typeof row.endsAt === 'string' && isoWithZone.test(row.endsAt) ? row.endsAt : null;
    const endLocal = endsAt ? isoToLocal(endsAt) : null;
    const rawMilestones = Array.isArray(row.milestones) ? row.milestones : [];
    if (rawMilestones.length > LIMITS.milestones) {
      drop(t('стрим'), t('занадто багато віх'));
      continue;
    }
    const milestones: PackMilestone[] = [];
    for (const mileEntry of rawMilestones) {
      const mile = asRecord(mileEntry);
      const kind = mile?.kind === 'tokens' ? 'tokens' : mile?.kind === 'reward' ? 'reward' : null;
      const name = mile && validText(mile.name, LIMITS.nameChars) ? mile.name.trim() : '';
      if (!mile || !kind || !name || !validInt(mile.watchMinutes, LIMITS.minutes) || !validIcon(mile.icon)) {
        drop(t('віха стриму'), t('некоректні поля'));
        continue;
      }
      const tokenType = validText(mile.tokenType, LIMITS.nameChars) ? mile.tokenType.trim() : null;
      if (kind === 'tokens' && (!tokenType || !seenTypes.has(nameKey(tokenType)))) {
        drop(`${t('віха')} «${name}»`, t('відсутній тип жетона'));
        continue;
      }
      milestones.push({
        kind,
        watchMinutes: mile.watchMinutes,
        amount: kind === 'tokens' && validInt(mile.amount, LIMITS.amount) ? mile.amount : 0,
        name,
        tokenType,
        icon: mile.icon,
      });
    }
    streams.push({
      startsAt: row.startsAt,
      endsAt: endLocal && endLocal >= startLocal ? endsAt : null,
      watchMinutes: validInt(row.watchMinutes, LIMITS.minutes) ? row.watchMinutes : 180,
      url: validUrl(row.url),
      note: validNullableText(row.note, LIMITS.noteChars),
      participants: (Array.isArray(row.participants) ? row.participants : [])
        .filter((value): value is string => typeof value === 'string' && Boolean(validUrl(value)))
        .slice(0, 20),
      milestones,
    });
  }

  return { pack: { format: PACK_FORMAT, version: PACK_VERSION, exportedAt: typeof root.exportedAt === 'string' ? root.exportedAt : '', tokenTypes, rewards, streams }, warnings };
}

export interface ImportCounts {
  tokenTypes: number;
  tokenTypesNew: number;
  rewards: number;
  rewardsNew: number;
  streams: number;
  streamsNew: number;
  streamsSkipped: number;
  streamsUpdated: number;
}

export interface ImportPlan {
  counts: ImportCounts;
  warnings: string[];
  newTypes: PackTokenType[];
  typeIds: Map<string, number>;
  newRewards: PackReward[];
  streams: Array<{ item: PackStream; startLocal: string; endLocal: string | null; existing: StreamRow | null; update: boolean }>;
}

export function buildPlan(pack: Pack, snapshot: Snapshot, updateExisting: boolean, warnings: string[] = []): ImportPlan {
  const typeIds = new Map<string, number>();
  for (const type of snapshot.tokenTypes) typeIds.set(nameKey(type.name), type.id);
  const newTypes: PackTokenType[] = [];
  for (const type of pack.tokenTypes) {
    if (!typeIds.has(nameKey(type.name))) newTypes.push(type);
  }

  const rewardKeys = new Set(
    snapshot.rewards.map((reward) => {
      const type = snapshot.tokenTypes.find((item) => item.id === reward.token_type_id);
      return `${nameKey(reward.name)}|${nameKey(type?.name ?? '')}`;
    }),
  );
  const newRewards: PackReward[] = [];
  for (const reward of pack.rewards) {
    const key = `${nameKey(reward.name)}|${nameKey(reward.tokenType)}`;
    if (rewardKeys.has(key)) continue;
    rewardKeys.add(key);
    newRewards.push(reward);
  }

  const streamByStart = new Map(snapshot.streams.map((stream) => [stream.starts_at, stream]));
  const streams: ImportPlan['streams'] = [];
  let skipped = 0;
  let updated = 0;
  let created = 0;
  for (const item of pack.streams) {
    const startLocal = isoToLocal(item.startsAt)!;
    const endLocal = item.endsAt ? isoToLocal(item.endsAt) : null;
    const existing = streamByStart.get(startLocal) ?? null;
    let update = false;
    if (existing) {
      if (updateExisting) {
        update = true;
        updated += 1;
      } else {
        skipped += 1;
      }
    } else {
      created += 1;
    }
    streams.push({ item, startLocal, endLocal, existing, update });
  }

  return {
    counts: {
      tokenTypes: pack.tokenTypes.length,
      tokenTypesNew: newTypes.length,
      rewards: pack.rewards.length,
      rewardsNew: newRewards.length,
      streams: pack.streams.length,
      streamsNew: created,
      streamsSkipped: skipped,
      streamsUpdated: updated,
    },
    warnings,
    newTypes,
    typeIds,
    newRewards,
    streams,
  };
}

function rewardInput(reward: PackReward, typeIds: Map<string, number>, sortOrder: number) {
  return {
    token_type_id: typeIds.get(nameKey(reward.tokenType)) ?? 0,
    name: reward.name,
    cost: reward.cost,
    icon: reward.icon,
    expires_at: reward.expiresAt
      ? (isoToLocal(reward.expiresAt)?.replace(' ', 'T') ?? null)
      : null,
    sort_order: sortOrder,
  };
}

function streamInput(entry: ImportPlan['streams'][number], typeIds: Map<string, number>): StreamInput {
  const { item, startLocal, endLocal, existing } = entry;
  const oldMilestones: StreamReward[] = existing?.rewards ?? [];
  const rewards: StreamInput['rewards'] = item.milestones.map((mile, index) => ({
    id: oldMilestones[index]?.id,
    kind: mile.kind,
    name: mile.name,
    watch_minutes: mile.watchMinutes,
    amount: mile.amount,
    icon: mile.icon,
    token_type_id: mile.tokenType ? (typeIds.get(nameKey(mile.tokenType)) ?? null) : null,
    sort_order: index * 10 + 10,
  }));
  // Не видаляємо старі віхи, щоб не зламати події сповіщень.
  for (let index = item.milestones.length; index < oldMilestones.length; index += 1) {
    const old = oldMilestones[index];
    rewards.push({
      id: old.id,
      kind: old.kind,
      name: old.name,
      watch_minutes: old.watch_minutes,
      amount: old.amount,
      icon: old.icon,
      token_type_id: old.token_type_id,
      sort_order: old.sort_order,
    });
  }
  return {
    id: existing?.id,
    starts_at: startLocal,
    ends_at: endLocal,
    custom_url: item.url,
    note: item.note,
    participant_urls: item.participants.join('\n'),
    rewards,
  };
}

export async function applyImport(plan: ImportPlan): Promise<void> {
  // Плагін SQL тримає пул з'єднань, тому BEGIN/COMMIT через execute не надійні.
  // Ідемпотентність забезпечують натуральні ключі: повторний імпорт нічого не дублює.
  for (const type of plan.newTypes) {
    const id = await saveTokenType({ name: type.name, icon: type.icon, sort_order: type.sortOrder });
    if (id) plan.typeIds.set(nameKey(type.name), id);
  }
  for (let i = 0; i < plan.newRewards.length; i += 1) {
    const input = rewardInput(plan.newRewards[i], plan.typeIds, i * 10 + 10);
    if (input.token_type_id) await saveReward(input);
  }
  for (const entry of plan.streams) {
    if (!entry.update && entry.existing) continue;
    await saveStream(streamInput(entry, plan.typeIds));
  }
}
