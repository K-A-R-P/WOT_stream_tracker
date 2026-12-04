<script lang="ts">
  import Icon from './Icon.svelte';
  import TokenTypesEditor from './TokenTypesEditor.svelte';
  import ExchangeView from './ExchangeView.svelte';
  import { api } from './api';
  import { setSetting } from './db';
  import type { Settings, Snapshot } from './types';

  interface Props {
    snapshot: Snapshot;
    onchanged: () => Promise<void> | void;
  }

  let { snapshot, onchanged }: Props = $props();

  type Tab = 'general' | 'links' | 'tokens' | 'exchange' | 'sounds';
  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'general', label: 'Поведінка' },
    { id: 'links', label: 'Посилання' },
    { id: 'tokens', label: 'Типи жетонів' },
    { id: 'exchange', label: 'Обмін' },
    { id: 'sounds', label: 'Звуки' },
  ];

  let tab = $state<Tab>('general');
  // svelte-ignore state_referenced_locally
  let streamUrl = $state(snapshot.settings.stream_url);
  // svelte-ignore state_referenced_locally
  let dropsUrl = $state(snapshot.settings.drops_url);
  // svelte-ignore state_referenced_locally
  let referralUrl = $state(snapshot.settings.referral_url);
  // svelte-ignore state_referenced_locally
  let authorName = $state(snapshot.settings.author_name);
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

  async function saveUrls() {
    busy = true;
    try {
      await setSetting('stream_url', streamUrl.trim() || snapshot.settings.stream_url);
      await setSetting('drops_url', dropsUrl.trim() || snapshot.settings.drops_url);
      await setSetting('referral_url', referralUrl.trim() || snapshot.settings.referral_url);
      await setSetting('author_name', authorName.trim() || snapshot.settings.author_name);
      await onchanged();
      message = 'Посилання збережено.';
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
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
    <h2 class="display">Налаштування</h2>
    <p class="meta">Усі дані зберігаються в одній базі SQLite</p>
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
      <h3 class="set-title">Поведінка</h3>
      {@render sw('minimize_to_tray', 'Згортати в трей при закритті', 'Вихід лише з меню трея')}
      {@render sw('autostart', 'Запускати з Windows', 'Автоматично при вході в систему')}
      {@render sw('auto_open_stream', 'Відкривати стрим автоматично', 'У момент початку стриму')}
      {@render sw('auto_mark_watched', 'Позначати переглянутим автоматично', 'Коли мине час перегляду стриму')}
      {@render sw('hide_past_streams', 'Приховувати минулі стрими', 'У списку та календарі розкладу')}
      {@render sw('animations', 'Анімації та ефекти', 'Живий фон, кільце, переходи між екранами, 3D-картки')}
    {:else if tab === 'links'}
      <h3 class="set-title">Посилання</h3>
      <div class="form-grid">
        <div class="field span-2">
          <label for="settings-stream-url">Глобальне посилання на стрим</label>
          <input id="settings-stream-url" class="input" bind:value={streamUrl} />
        </div>
        <div class="field">
          <label for="settings-drops-url">Посилання на Drops</label>
          <input id="settings-drops-url" class="input" bind:value={dropsUrl} />
        </div>
        <div class="field">
          <label for="settings-referral-url">Реферальне посилання</label>
          <input id="settings-referral-url" class="input" bind:value={referralUrl} />
        </div>
        <div class="field span-2">
          <label for="settings-author">Ім’я автора</label>
          <input id="settings-author" class="input" bind:value={authorName} />
        </div>
      </div>
      <div class="row" style="margin-top: 16px">
        <button class="btn primary" type="button" onclick={saveUrls} disabled={busy}>
          <Icon name="save" size={15} />
          Зберегти
        </button>
      </div>
    {:else if tab === 'tokens'}
      <h3 class="set-title">Типи жетонів</h3>
      <TokenTypesEditor types={snapshot.tokenTypes} onchange={onchanged} />
    {:else if tab === 'exchange'}
      <ExchangeView {snapshot} onchanged={onchanged} />
    {:else if tab === 'sounds'}
      <h3 class="set-title">Звуки</h3>
      {@render sw('play_event_sounds', 'Звуки подій', 'Початок і завершення стриму')}
      {@render sw('play_hover_sound', 'Звук при наведенні', 'М’який відгук на кнопки')}
      <p class="hint" style="text-align: left; margin: 14px 0">
        Файли start.wav, finish.wav та hover.wav лежать у папці даних застосунку. Замініть будь-який із них власним WAV-файлом.
      </p>
      <button class="btn ghost" type="button" onclick={openSounds}>
        <Icon name="folder" size={15} />
        Відкрити папку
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
