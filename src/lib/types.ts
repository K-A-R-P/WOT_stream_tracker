export type IconName =
  | 'calendar'
  | 'clock'
  | 'coin'
  | 'gem'
  | 'bolt'
  | 'trophy'
  | 'settings'
  | 'gift'
  | 'heart'
  | 'external'
  | 'play'
  | 'check'
  | 'plus'
  | 'pencil'
  | 'trash'
  | 'close'
  | 'minimize'
  | 'tray'
  | 'chevron'
  | 'sound'
  | 'link'
  | 'paste'
  | 'save'
  | 'search'
  | 'info'
  | 'shield'
  | 'lock'
  | 'star'
  | 'crown'
  | 'drop'
  | 'refresh'
  | 'copy'
  | 'folder'
  | 'warning'
  | 'list';

export interface TokenType {
  id: number;
  name: string;
  /** Шлях до PNG або data URL. */
  icon: string;
  sort_order: number;
}

export interface StreamToken {
  token_type_id: number;
  amount: number;
  name?: string;
  color?: string;
  icon?: string;
}

export interface StreamReward {
  id: number;
  stream_id: number;
  kind: 'reward' | 'tokens';
  name: string;
  watch_minutes: number;
  amount: number;
  /** Для kind='tokens' — який тип жетонів видається. */
  token_type_id: number | null;
  icon: string;
  sort_order: number;
}

export interface StreamRow {
  id: number;
  starts_at: string;
  ends_at: string | null;
  watch_minutes: number;
  custom_url: string | null;
  note: string | null;
  participant_urls: string;
  watched: boolean;
  watched_minutes: number | null;
  watched_source?: string | null;
  viewing_started_ms: number | null;
  last_tick_ms: number | null;
  rewards: StreamReward[];
}

export interface RewardRow {
  id: number;
  token_type_id: number;
  name: string;
  cost: number;
  icon: string;
  expires_at: string | null;
  sort_order: number;
  token_name: string;
  token_icon: string;
  collected: number;
  unlocked: boolean;
}

export interface StreamEvent {
  stream_id: number;
  kind: 'opened' | 'completed_notified';
}

export interface Settings {
  language: 'ua' | 'en';
  stream_url: string;
  drops_url: string;
  referral_url: string;
  hide_past_streams: boolean;
  minimize_to_tray: boolean;
  auto_open_stream: boolean;
  auto_mark_watched: boolean;
  autostart: boolean;
  play_event_sounds: boolean;
  play_hover_sound: boolean;
  animations: boolean;
}

export interface MilestoneEvent {
  stream_id: number;
  milestone_id: number;
}

export interface DailyOpenEvent {
  stream_id: number;
  day: string;
}

export interface Snapshot {
  tokenTypes: TokenType[];
  rewards: RewardRow[];
  streams: StreamRow[];
  settings: Settings;
  events: StreamEvent[];
  milestoneEvents: MilestoneEvent[];
  dailyOpenEvents: DailyOpenEvent[];
}

export interface StreamRewardInput {
  id?: number;
  kind?: 'reward' | 'tokens';
  name: string;
  watch_minutes: number;
  amount?: number;
  token_type_id?: number | null;
  icon?: string;
  sort_order?: number;
}

export interface StreamInput {
  id?: number;
  starts_at: string;
  ends_at?: string | null;
  custom_url: string | null;
  note: string | null;
  participant_urls?: string;
  /** Усі жетони та нагороди — однакові віхи з власним часом перегляду. */
  rewards: StreamRewardInput[];
}

export interface TokenTypeInput {
  id?: number;
  name: string;
  icon: string;
  sort_order: number;
}

export interface RewardInput {
  id?: number;
  token_type_id: number;
  name: string;
  cost: number;
  icon?: string;
  expires_at?: string | null;
  sort_order: number;
}

export interface UpdateInfo {
  version: string;
  body: string | null;
}

export interface ParticipantStatus {
  url: string;
  login: string;
  online: boolean;
}

export type SoundKind = 'start' | 'finish' | 'milestone' | 'hover';
export type EventKind = StreamEvent['kind'];
