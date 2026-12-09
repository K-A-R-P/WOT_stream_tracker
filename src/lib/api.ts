import { invoke } from '@tauri-apps/api/core';
import { disable, enable } from '@tauri-apps/plugin-autostart';
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from '@tauri-apps/plugin-notification';
import type { ParticipantStatus, SoundKind, UpdateInfo } from './types';

let dropsCache: { url: string | null; at: number } | null = null;

// The only place that knows Rust command names.
export const api = {
  openUrl: (url: string) => invoke<void>('open_url', { url }),
  resolveDropsStream: async (): Promise<string | null> => {
    if (dropsCache && Date.now() - dropsCache.at < 30_000) return dropsCache.url;
    const url = await invoke<string | null>('resolve_drops_stream');
    dropsCache = { url, at: Date.now() };
    return url;
  },
  playSound: (kind: SoundKind) => invoke<void>('play_sound', { kind }),
  showWindow: () => invoke<void>('show_window'),
  hideWindow: () => invoke<void>('hide_window'),
  toggleWindow: () => invoke<void>('toggle_window'),
  quit: () => invoke<void>('quit_app'),
  setMinimizeToTray: (enabled: boolean) =>
    invoke<void>('set_minimize_to_tray', { enabled }),
  setTrayLive: (live: boolean) => invoke<void>('set_tray_live', { live }),
  checkParticipants: (urls: string[]) =>
    invoke<ParticipantStatus[]>('check_participants_online', { urls }),
  openSoundsDir: () => invoke<void>('open_sounds_dir'),
  openLogsDir: () => invoke<void>('open_logs_dir'),
  openDataDir: () => invoke<void>('open_app_data_dir'),
  openBackupsDir: () => invoke<void>('open_backups_dir'),
  backupDbPath: () => invoke<string>('backup_db_path'),
  twitchStatus: () => invoke<string>('twitch_api_status'),
  checkUpdate: () => invoke<UpdateInfo | null>('check_update'),
  installUpdate: () => invoke<void>('install_update'),
  enableAutostart: () => enable(),
  disableAutostart: () => disable(),
  notify: async (title: string, body: string) => {
    let granted = await isPermissionGranted();
    if (!granted) {
      granted = (await requestPermission()) === 'granted';
    }
    if (granted) {
      await sendNotification({ title, body });
    }
  },
  notifyRich: async (title: string, body: string, image: string, subtitle?: string) => {
    let granted = await isPermissionGranted();
    if (!granted) {
      granted = (await requestPermission()) === 'granted';
    }
    if (!granted) return;
    try {
      await invoke<void>('notify_rich', { title, body, image, subtitle: subtitle ?? null, soundName: null });
    } catch (err) {
      // Якщо toast із картинкою не показався — завжди показуємо звичайний текст.
      console.warn('rich notification failed:', err);
      await sendNotification({ title, body });
    }
  },
};
