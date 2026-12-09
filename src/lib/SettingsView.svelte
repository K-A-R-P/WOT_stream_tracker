<script lang="ts">
  import Icon from './Icon.svelte';
  import TokenTypesEditor from './TokenTypesEditor.svelte';
  import ExchangeView from './ExchangeView.svelte';
  import { api } from './api';
  import { backupDatabase, setSetting } from './db';
  import { isHttpUrl } from './format';
  import type { Settings, Snapshot } from './types';
  import { t } from './i18n.svelte';

  interface Props {
    snapshot: Snapshot;
    onchanged: () => Promise<void> | void;
  }

  let { snapshot, onchanged }: Props = $props();

  type Tab = 'general' | 'links' | 'tokens' | 'exchange' | 'sounds';
  const tabs = $derived<Array<{ id: Tab; label: string }>>([
    { id: 'general', label: t('Поведінка') },
    { id: 'links', label: t('Посилання') },
    { id: 'tokens', label: t('Типи жетонів') },
    { id: 'exchange', label: t('База даних') },
    { id: 'sounds', label: t('Звуки') },
  ]);

  let tab = $state<Tab>('general');
  // svelte-ignore state_referenced_locally
  let streamUrl = $state(snapshot.settings.stream_url);
  // svelte-ignore state_referenced_locally
  let dropsUrl = $state(snapshot.settings.drops_url);
  // svelte-ignore state_referenced_locally
  let referralUrl = $state(snapshot.settings.referral_url);
  let message = $state('');
  let busy = $state(false);

  async function toggle(key: keyof Settings, value: boolean) {
    try {
      if (key === 'autostart') {
        if (value) await api.enableAutostart();
        else await api.disableAutostart();
      }
      await setSetting(key, value);
      await onchanged();
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
    }
  }

  let urlError = $state('');

  function normalizeUrl(value: string, fallback: string): string {
    let url = value.trim() || fallback;
    if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
    if (url && !isHttpUrl(url)) {
      throw new Error(t('Посилання має починатися з http:// або https://.'));
    }
    return url;
  }

  async function saveUrls() {
    busy = true;
    urlError = '';
    try {
      const stream = normalizeUrl(streamUrl, snapshot.settings.stream_url);
      const drops = normalizeUrl(dropsUrl, snapshot.settings.drops_url);
      const referral = normalizeUrl(referralUrl, snapshot.settings.referral_url);
      streamUrl = stream;
      dropsUrl = drops;
      referralUrl = referral;
      await setSetting('stream_url', stream);
      await setSetting('drops_url', drops);
      await setSetting('referral_url', referral);
      await onchanged();
      message = t('Посилання збережено.');
    } catch (err) {
      urlError = err instanceof Error ? err.message : String(err);
      message = '';
    } finally {
      busy = false;
    }
  }

  async function openSounds() {
    try {
      await api.openSoundsDir();
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
    }
  }

  async function openLogs() {
    try {
      await api.openLogsDir();
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
    }
  }

  async function openBackups() {
    try {
      await api.openBackupsDir();
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
    }
  }

  async function createBackup() {
    try {
      const path = await api.backupDbPath();
      await backupDatabase(path);
      message = t('Резервну копію збережено.');
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
    }
  }

  let updateInfo = $state<{ version: string; body: string | null } | null>(null);
  let updateBusy = $state(false);

  async function checkUpdates() {
    updateBusy = true;
    try {
      updateInfo = await api.checkUpdate();
      message = updateInfo
        ? `${t('Доступне оновлення')} ${updateInfo.version}`
        : t('Ви використовуєте останню версію');
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
    } finally {
      updateBusy = false;
    }
  }

  let twitchStatusText = $state('');
  let twitchBusy = $state(false);

  async function checkTwitch() {
    twitchBusy = true;
    try {
      const url = await api.twitchStatus();
      twitchStatusText = url
        ? `${t('Twitch API: OK')} · ${url}`
        : t('Twitch API: OK');
    } catch (err) {
      twitchStatusText = `${t('Twitch API: помилка')}: ${err instanceof Error ? err.message : String(err)}`;
    } finally {
      twitchBusy = false;
    }
  }

  async function installUpdate() {
    updateBusy = true;
    message = t('Оновлення встановлюється…');
    try {
      await api.installUpdate();
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
      updateBusy = false;
    }
  }
</script>

{#snippet sw(key: keyof Settings, title: string, desc: string)}
  <div class="switch-row">
    <div class="switch-copy">
      <strong>{title}</strong>
      <span>{desc}</span>
    </div>
    <button
      class="switch"
      class:on={Boolean(snapshot.settings[key])}
      type="button"
      aria-label={title}
      aria-pressed={Boolean(snapshot.settings[key])}
      onclick={() => toggle(key, !snapshot.settings[key])}
    ></button>
  </div>
{/snippet}

<div class="view-head">
  <div>
    <h2 class="display">{t('Налаштування')}</h2>
    <p class="meta">{t('Усі дані зберігаються в одній базі SQLite')}</p>
  </div>
</div>

<div class="set">
  <nav class="panel set-nav">
    {#each tabs as item (item.id)}
      <button
        class:on={tab === item.id}
        type="button"
        onclick={() => {
          tab = item.id;
          message = '';
        }}
      >
        {item.label}
      </button>
    {/each}
  </nav>

  <section class="panel set-body scroll">
    {#if tab === 'general'}
      <h3 class="set-title">{t('Поведінка')}</h3>
      {@render sw('minimize_to_tray', t('Згортати в трей при закритті'), t('Вихід лише з меню трея'))}
      {@render sw('autostart', t('Запускати з Windows'), t('Автоматично при вході в систему'))}
      {@render sw('auto_open_stream', t('Відкривати стрим автоматично'), t('У момент початку стриму'))}
      {@render sw('auto_mark_watched', t('Позначати переглянутим автоматично'), t('Коли мине час перегляду стриму'))}
      {@render sw('hide_past_streams', t('Приховувати минулі стрими'), t('У списку та календарі розкладу'))}
      {@render sw('animations', t('Анімації та ефекти'), t('Живий фон, кільце, переходи між екранами, 3D-картки'))}
      <div class="row service-actions">
        <button class="btn ghost" type="button" onclick={() => void openLogs()}>
          <Icon name="list" size={14} /> {t('Відкрити логи')}
        </button>
      </div>
      <div class="row service-actions">
        <button class="btn ghost" type="button" disabled={updateBusy} onclick={() => void checkUpdates()}>
          <Icon name="refresh" size={14} /> {updateBusy ? t('Перевірка…') : t('Перевірити оновлення')}
        </button>
        {#if updateInfo}
          <button class="btn primary" type="button" disabled={updateBusy} onclick={() => void installUpdate()}>
            <Icon name="bolt" size={14} /> {t('Встановити')} {updateInfo.version}
          </button>
          {#if updateInfo.body}
            <div class="update-notes">{updateInfo.body}</div>
          {/if}
        {/if}
      </div>
    {:else if tab === 'links'}
      <h3 class="set-title">{t('Посилання')}</h3>
      <div class="form-grid">
        <div class="field span-2">
          <label for="settings-stream-url">{t('Глобальне посилання на стрим')}</label>
          <input id="settings-stream-url" class="input" bind:value={streamUrl} />
        </div>
        <div class="field">
          <label for="settings-drops-url">{t('Посилання на Drops')}</label>
          <input id="settings-drops-url" class="input" bind:value={dropsUrl} />
        </div>
        <div class="field">
          <label for="settings-referral-url">{t('Реферальне посилання')}</label>
          <input id="settings-referral-url" class="input" bind:value={referralUrl} />
        </div>
      </div>
      {#if urlError}
        <div class="badge gold" style="justify-content: flex-start; margin-top: 10px">
          <Icon name="warning" size={13} /> {urlError}
        </div>
      {/if}
      <div class="service-actions">
        <button class="btn ghost" type="button" disabled={twitchBusy} onclick={() => void checkTwitch()}>
          <Icon name="bolt" size={14} /> {twitchBusy ? t('Перевірка…') : t('Перевірити Twitch API')}
        </button>
        {#if twitchStatusText}
          <div class="update-notes">{twitchStatusText}</div>
        {/if}
      </div>
      <div class="row" style="margin-top: 16px">
        <button class="btn primary" type="button" onclick={saveUrls} disabled={busy}>
          <Icon name="save" size={15} />
          {t('Зберегти')}
        </button>
      </div>
    {:else if tab === 'tokens'}
      <h3 class="set-title">{t('Типи жетонів')}</h3>
      <TokenTypesEditor types={snapshot.tokenTypes} onchange={onchanged} />
    {:else if tab === 'exchange'}
      <div class="row service-actions">
        <button class="btn ghost" type="button" onclick={() => void createBackup()}>
          <Icon name="save" size={14} /> {t('Зберегти резервну копію')}
        </button>
        <button class="btn ghost" type="button" onclick={() => void openBackups()}>
          <Icon name="folder" size={14} /> {t('Відкрити папку бекапів')}
        </button>
      </div>
      <ExchangeView {snapshot} onchanged={onchanged} />
    {:else if tab === 'sounds'}
      <h3 class="set-title">{t('Звуки')}</h3>
      {@render sw('play_event_sounds', t('Звуки подій'), t('Початок і завершення стриму'))}
      {@render sw('play_hover_sound', t('Звук при наведенні'), t('М’який відгук на кнопки'))}
      <p class="hint" style="text-align: left; margin: 14px 0">
        {t('Файли start.wav, finish.wav та hover.wav лежать у папці даних застосунку. Замініть будь-який із них власним WAV-файлом.')}
      </p>
      <button class="btn ghost" type="button" onclick={openSounds}>
        <Icon name="folder" size={15} />
        {t('Відкрити папку')}
      </button>
    {/if}

    {#if message}
      <div class="badge gold" style="justify-content: flex-start; margin-top: 16px">
        <Icon name="info" size={13} />
        {message}
      </div>
    {/if}
  </section>
</div>
