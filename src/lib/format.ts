export const DROPS_URL = 'https://www.twitch.tv/drops/inventory';
export const DEFAULT_STREAM_URL = 'https://www.twitch.tv/worldoftanks';

export function parseLocal(value: string): number {
  if (!value) return Number.NaN;
  return new Date(value.replace(' ', 'T')).getTime();
}

export function formatDate(value: string): string {
  const time = parseLocal(value);
  if (Number.isNaN(time)) return value;
  return new Date(time).toLocaleDateString('uk-UA', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatTime(value: string): string {
  const time = parseLocal(value);
  if (Number.isNaN(time)) return '';
  return new Date(time).toLocaleTimeString('uk-UA', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatCountdown(ms: number): string {
  if (ms <= 0) return 'триває зараз';
  const totalMinutes = Math.floor(ms / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days} д ${hours} год ${minutes} хв`;
  if (hours > 0) return `${hours} год ${minutes} хв`;
  return `${minutes} хв`;
}

export function pluralTokens(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'жетон';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'жетони';
  return 'жетонів';
}

export function localInputNow(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 16);
}

export function isHttpUrl(value: string): boolean {
  return /^https?:\/\/\S+$/i.test(value.trim());
}

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
