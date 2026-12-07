<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import Drawer from './Drawer.svelte';
  import { tooltip } from './tooltip';
  import { api } from './api';
  import { DEFAULT_REWARD_ICON, DEFAULT_TOKEN_ICON } from './db';
  import { isHttpUrl, localInputNow } from './format';
  import type {
    ParticipantStatus,
    StreamInput,
    StreamRewardInput,
    StreamRow,
    TokenType,
  } from './types';
  import { t } from './i18n.svelte';

  interface Props {
    stream: StreamRow | null;
    tokenTypes: TokenType[];
    onsave: (input: StreamInput) => Promise<void> | void;
    oncancel: () => void;
  }

  let { stream, tokenTypes, onsave, oncancel }: Props = $props();

  type RewardDraft = StreamRewardInput & {
    key: number;
    kind: 'reward' | 'tokens';
    amount: number;
    token_type_id: number;
  };

  const REWARD_ICONS = [
    { src: '/reward-icons/dice.png', label: 'Гральні кубики' },
    { src: '/reward-icons/crew-medals.png', label: 'Екіпаж і медалі' },
    { src: '/reward-icons/focus-on-target.png', label: 'Фокус на цілі' },
    { src: '/reward-icons/consumables.png', label: 'Розхідники' },
  ];

  const firstTokenTypeId = () => Number(tokenTypes[0]?.id ?? 0);

  // svelte-ignore state_referenced_locally
  let startsAt = $state(stream?.starts_at ?? localInputNow());
  // svelte-ignore state_referenced_locally
  let endsAt = $state(stream?.ends_at ?? '');
  // svelte-ignore state_referenced_locally
  let customUrl = $state(stream?.custom_url ?? '');
  // svelte-ignore state_referenced_locally
  let participantUrls = $state(stream?.participant_urls ?? '');
  // svelte-ignore state_referenced_locally
  let showParticipants = $state(Boolean(stream?.participant_urls?.trim()));
  // Усі жетони й нагороди — однакові віхи. Новий стрим стартує з однією жетонною віхою (її можна видалити).
  // svelte-ignore state_referenced_locally
  let rewards = $state<RewardDraft[]>(
    stream
      ? stream.rewards.map((reward) => ({
          key: reward.id,
          id: reward.id,
          kind: reward.kind ?? 'reward',
          name: reward.name,
          watch_minutes: reward.watch_minutes,
          amount: reward.amount ?? 0,
          token_type_id: Number(reward.token_type_id ?? firstTokenTypeId()),
          icon: reward.icon,
          sort_order: reward.sort_order,
        }))
      : [
          {
            key: 1,
            kind: 'tokens',
            name: 'Жетони',
            amount: 5,
            watch_minutes: 180,
            token_type_id: firstTokenTypeId(),
            icon: DEFAULT_TOKEN_ICON,
          },
        ],
  );
  let nextKey = $state(10_000);
  let openIcon = $state<number | null>(null);
  let error = $state('');
  let saving = $state(false);

  // Статус онлайну для кожного учасника — оновлюється раз на 30 секунд.
  type ParticipantState = 'checking' | 'online' | 'offline' | 'unknown';
  const STATE_LABEL = $derived<Record<ParticipantState, string>>({
    checking: t('перевіряємо…'),
    online: t('в ефірі'),
    offline: t('не в ефірі'),
    unknown: t('неможливо перевірити'),
  });
  let participantStates = $state<Record<string, ParticipantState>>({});
  let statusChecked = $state(false);
  let statusLoading = $state(false);
  let statusCheckAt = 0;
  let statusTimer: number | undefined;

  const participantLines = $derived(
    participantUrls
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
  );
  const onlineCount = $derived(
    participantLines.filter((url) => participantStates[url] === 'online').length,
  );

  function channelLabel(url: string): string {
    try {
      const parsed = new URL(url);
      return parsed.pathname.split('/').filter(Boolean)[0] || parsed.hostname;
    } catch {
      return url;
    }
  }

  function stateOf(url: string): ParticipantState {
    return participantStates[url] ?? (statusChecked ? 'unknown' : 'checking');
  }

  async function checkStatus(force = false) {
    const lines = participantLines;
    if (!lines.length) {
      participantStates = {};
      statusChecked = false;
      return;
    }
    if (!force && Date.now() - statusCheckAt < 30_000) return;
    statusLoading = true;
    try {
      const statuses: ParticipantStatus[] = await api.checkParticipants(lines);
      const byUrl = new Map(statuses.map((item) => [item.url, item.online]));
      const next: Record<string, ParticipantState> = {};
      for (const url of lines) {
        next[url] = byUrl.has(url) ? (byUrl.get(url) ? 'online' : 'offline') : 'unknown';
      }
      participantStates = next;
    } catch {
      const next: Record<string, ParticipantState> = {};
      for (const url of lines) next[url] = 'unknown';
      participantStates = next;
    } finally {
      statusChecked = true;
      statusCheckAt = Date.now();
      statusLoading = false;
    }
  }

  function scheduleStatusCheck() {
    window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => void checkStatus(true), 700);
  }

  onMount(() => {
    if (showParticipants) void checkStatus();
    const interval = window.setInterval(() => {
      if (showParticipants) void checkStatus(true);
    }, 30_000);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(statusTimer);
    };
  });

  const tokenIcon = (typeId: number) =>
    tokenTypes.find((type) => type.id === typeId)?.icon || DEFAULT_TOKEN_ICON;

  async function pasteUrl() {
    try {
      customUrl = await navigator.clipboard.readText();
      error = '';
    } catch {
      error = t('Не вдалося прочитати буфер обміну. Вставте посилання вручну.');
    }
  }

  function suggestMinutes(): number {
    const last = rewards.reduce((max, reward) => Math.max(max, Number(reward.watch_minutes) || 0), 0);
    return last > 0 ? last + 60 : 180;
  }

  function addReward() {
    rewards.push({
      key: nextKey++,
      kind: 'reward',
      name: '',
      amount: 0,
      watch_minutes: suggestMinutes(),
      token_type_id: firstTokenTypeId(),
      icon: DEFAULT_REWARD_ICON,
    });
  }

  function addTokens() {
    rewards.push({
      key: nextKey++,
      kind: 'tokens',
      name: 'Жетони',
      amount: 5,
      watch_minutes: suggestMinutes(),
      token_type_id: firstTokenTypeId(),
      icon: DEFAULT_TOKEN_ICON,
    });
  }

  function removeReward(index: number) {
    rewards.splice(index, 1);
  }

  async function submit() {
    if (!startsAt) {
      error = t('Вкажіть дату і час стриму.');
      return;
    }
    if (customUrl.trim() && !isHttpUrl(customUrl)) {
      error = t('Посилання має починатися з http:// або https://.');
      return;
    }
    const participantLines = participantUrls
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (participantLines.some((line) => !isHttpUrl(line))) {
      error = t('Кожне посилання учасника має починатися з http:// або https://.');
      return;
    }
    const valid = rewards.filter((reward) =>
      reward.kind === 'tokens' ? Number(reward.amount) > 0 : Boolean(reward.name.trim()),
    );
    if (valid.some((reward) => reward.kind === 'tokens' && !reward.token_type_id)) {
      error = t('Спочатку додайте тип жетона у налаштуваннях.');
      return;
    }
    error = '';
    saving = true;
    try {
      await onsave({
        id: stream?.id,
        starts_at: startsAt,
        ends_at: endsAt.trim() || null,
        custom_url: customUrl.trim() || null,
        note: stream?.note ?? null,
        participant_urls: participantLines.join('\n'),
        rewards: valid
          .map((reward, index) => ({ reward, index }))
          .sort(
            (a, b) =>
              (Number(a.reward.watch_minutes) || 0) - (Number(b.reward.watch_minutes) || 0) ||
              a.index - b.index,
          )
          .map(({ reward }, order) => ({
            id: reward.id,
            kind: reward.kind,
            name: reward.kind === 'tokens' ? 'Жетони' : reward.name.trim(),
            amount: reward.kind === 'tokens' ? Number(reward.amount) || 0 : 0,
            watch_minutes: Math.max(1, Number(reward.watch_minutes) || 1),
            token_type_id: reward.kind === 'tokens' ? Number(reward.token_type_id) || null : null,
            icon: reward.icon || (reward.kind === 'tokens' ? DEFAULT_TOKEN_ICON : DEFAULT_REWARD_ICON),
            sort_order: order * 10 + 10,
          })),
      });
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    } finally {
      saving = false;
    }
  }
</script>

<Drawer
  title={stream ? t('Редагувати стрим') : t('Новий стрим')}
  subtitle={t('Жетони та нагороди за перегляд')}
  onclose={oncancel}
>
  <div class="form-grid">
    <div class="field">
      <label for="stream-start">{t('Дата і час початку')}</label>
      <input id="stream-start" class="input" type="datetime-local" bind:value={startsAt} />
    </div>
    <div class="field">
      <label for="stream-end">{t('Дата і час кінця')}</label>
      <input id="stream-end" class="input" type="datetime-local" bind:value={endsAt} />
    </div>

    <div class="field span-2">
      <label for="stream-url">{t('Власне посилання на стрим')}</label>
      <div class="row">
        <input
          id="stream-url"
          class="input inline"
          type="url"
          bind:value={customUrl}
          placeholder={t('Залишайте порожнім, щоб використовувати глобальне')}
        />
        <button class="icon-btn small" type="button" onclick={pasteUrl} use:tooltip={t('Вставити з буфера')}>
          <Icon name="paste" size={15} />
        </button>
      </div>
    </div>

    <div class="field span-2 participants-field">
      <button
        class="participants-toggle"
        type="button"
        aria-expanded={showParticipants}
        onclick={() => {
          showParticipants = !showParticipants;
          if (showParticipants) void checkStatus();
        }}
      >
        <Icon name="chevron" size={14} class={showParticipants ? 'chev-open' : ''} />
        {t('Учасники стриму')} {participantLines.length
          ? statusChecked
            ? `· ${onlineCount} ${t('в ефірі')}`
            : t('· заповнено')
          : ''}
      </button>
      {#if showParticipants}
        <textarea
          class="input"
          rows="3"
          bind:value={participantUrls}
          oninput={scheduleStatusCheck}
          placeholder={t('https://www.twitch.tv/перший\nhttps://www.twitch.tv/другий')}
          aria-label={t('Посилання учасників, по одному в рядку')}
        ></textarea>
        <p class="participants-hint">{t('Одне посилання в рядку. Якщо заповнено — автовідкриття перевіряє тільки їх, у вказаному порядку.')}</p>
        {#if participantLines.length}
          <div class="participant-status-list">
            {#each participantLines as url, index (index)}
              <div class="participant-status-row">
                <span class="status-dot {stateOf(url)}" aria-hidden="true"></span>
                <span class="status-channel">{channelLabel(url)}</span>
                <span class="status-label">{STATE_LABEL[stateOf(url)]}</span>
              </div>
            {/each}
          </div>
          <button
            class="participant-refresh"
            type="button"
            disabled={statusLoading}
            onclick={() => void checkStatus(true)}
          >
            <Icon name="refresh" size={13} />
            {t('Оновити статус')}
          </button>
        {/if}
      {/if}
    </div>

    <div class="field span-2">
      <div id="stream-milestones-label" class="field-label">{t('Нагороди та жетони за часом перегляду')}</div>
      <div class="editor-list" role="group" aria-labelledby="stream-milestones-label">
        {#each rewards as reward, index (reward.key)}
          <div class="milestone-row">
            <input
              class="input"
              type="number"
              min="1"
              bind:value={reward.watch_minutes}
              aria-label={t('Хвилини перегляду')}
            />
            {#if reward.kind === 'tokens'}
              <div class="token-milestone-input">
                <img src={tokenIcon(reward.token_type_id)} alt="" />
                <select class="select" bind:value={reward.token_type_id} aria-label={t('Тип жетонів')}>
                  {#each tokenTypes as type (type.id)}
                    <option value={type.id}>{type.name}</option>
                  {:else}
                    <option value={0}>{t('Немає типів жетонів')}</option>
                  {/each}
                </select>
                <input
                  class="input"
                  type="number"
                  min="1"
                  max="999"
                  bind:value={reward.amount}
                  aria-label={t('Кількість жетонів')}
                />
              </div>
            {:else}
              <div class="reward-name-input">
                <button
                  class="reward-icon-btn"
                  type="button"
                  onclick={() => (openIcon = openIcon === reward.key ? null : reward.key)}
                  use:tooltip={t('Вибрати іконку нагороди')}
                >
                  <img src={reward.icon || DEFAULT_REWARD_ICON} alt="" />
                </button>
                <input class="input" bind:value={reward.name} placeholder={t('Наприклад, камуфляж')} aria-label={t('Нагорода')} />
                {#if openIcon === reward.key}
                  <div class="reward-icon-menu">
                    {#each REWARD_ICONS as icon (icon.src)}
                      <button
                        type="button"
                        class:chosen={reward.icon === icon.src}
                        onclick={() => {
                          reward.icon = icon.src;
                          openIcon = null;
                        }}
                      >
                        <img src={icon.src} alt="" />
                        <span>{t(icon.label)}</span>
                      </button>
                    {/each}
                  </div>
                {/if}
              </div>
            {/if}
            <button class="icon-btn small" type="button" onclick={() => removeReward(index)} use:tooltip={t('Видалити')}>
              <Icon name="trash" size={14} />
            </button>
          </div>
        {:else}
          <div class="empty">{t('Нагород і жетонів поки немає.')}</div>
        {/each}
        <div class="row milestone-actions">
          <button class="btn ghost" type="button" onclick={addReward}>
            <Icon name="plus" size={14} /> {t('Додати нагороду')}
          </button>
          <button class="btn ghost" type="button" onclick={addTokens}>
            <Icon name="plus" size={14} /> {t('Додати жетони')}
          </button>
        </div>
      </div>
    </div>

    {#if error}
      <div class="field span-2">
        <div class="badge gold" style="justify-content: flex-start">
          <Icon name="warning" size={13} />
          {error}
        </div>
      </div>
    {/if}
  </div>

  {#snippet footer()}
    <button class="btn ghost" type="button" onclick={oncancel}>{t('Скасувати')}</button>
    <button class="btn primary" type="button" onclick={submit} disabled={saving}>
      <Icon name="save" size={15} />
      {t('Зберегти')}
    </button>
  {/snippet}
</Drawer>
