<script lang="ts">
  import Icon from './Icon.svelte';
  import Drawer from './Drawer.svelte';
  import { DEFAULT_REWARD_ICON, DEFAULT_TOKEN_ICON } from './db';
  import { isHttpUrl, localInputNow } from './format';
  import type { StreamInput, StreamRewardInput, StreamRow, TokenType } from './types';

  interface Props {
    stream: StreamRow | null;
    tokenTypes: TokenType[];
    onsave: (input: StreamInput) => Promise<void> | void;
    oncancel: () => void;
  }

  let { stream, tokenTypes, onsave, oncancel }: Props = $props();

  type RewardDraft = StreamRewardInput & { key: number; kind: 'reward' | 'tokens'; amount: number };

  // svelte-ignore state_referenced_locally
  let startsAt = $state(stream?.starts_at ?? localInputNow());
  // svelte-ignore state_referenced_locally
  let endsAt = $state(stream?.ends_at ?? '');
  // svelte-ignore state_referenced_locally
  let watchMinutes = $state(stream?.watch_minutes ?? 180);
  // svelte-ignore state_referenced_locally
  let customUrl = $state(stream?.custom_url ?? '');
  // svelte-ignore state_referenced_locally
  let tokenTypeId = $state(Number(stream?.tokens[0]?.token_type_id ?? tokenTypes[0]?.id ?? 0));
  // svelte-ignore state_referenced_locally
  let tokenAmount = $state(stream?.tokens[0]?.amount ?? 0);
  // svelte-ignore state_referenced_locally
  let rewards = $state<RewardDraft[]>(
    (stream?.rewards ?? []).map((reward) => ({
      key: reward.id,
      id: reward.id,
      kind: reward.kind ?? 'reward',
      name: reward.name,
      watch_minutes: reward.watch_minutes,
      amount: reward.amount ?? 0,
      icon: reward.icon,
      sort_order: reward.sort_order,
    })),
  );
  let nextKey = $state(10_000);
  let error = $state('');
  let saving = $state(false);

  const selectedToken = $derived(tokenTypes.find((type) => type.id === tokenTypeId));

  async function pasteUrl() {
    try {
      customUrl = await navigator.clipboard.readText();
      error = '';
    } catch {
      error = 'Не вдалося прочитати буфер обміну. Вставте посилання вручну.';
    }
  }

  function addReward() {
    rewards.push({
      key: nextKey++,
      kind: 'reward',
      name: '',
      amount: 0,
      watch_minutes: Math.min(30, Number(watchMinutes) || 180),
      icon: DEFAULT_REWARD_ICON,
    });
  }

  function addTokens() {
    rewards.push({
      key: nextKey++,
      kind: 'tokens',
      name: 'Жетони',
      amount: 10,
      watch_minutes: Math.min(360, Math.max(30, Number(watchMinutes) || 180)),
      icon: DEFAULT_TOKEN_ICON,
    });
  }

  function removeReward(index: number) {
    rewards.splice(index, 1);
  }

  async function submit() {
    if (!startsAt) {
      error = 'Вкажіть дату і час стриму.';
      return;
    }
    if (!tokenTypeId) {
      error = 'Спочатку додайте тип жетона у налаштуваннях.';
      return;
    }
    if (customUrl.trim() && !isHttpUrl(customUrl)) {
      error = 'Посилання має починатися з http:// або https://.';
      return;
    }
    error = '';
    saving = true;
    try {
      await onsave({
        id: stream?.id,
        starts_at: startsAt,
        ends_at: endsAt.trim() || null,
        watch_minutes: Number(watchMinutes) || 180,
        custom_url: customUrl.trim() || null,
        note: stream?.note ?? null,
        token_type_id: Number(tokenTypeId),
        token_amount: Math.max(0, Number(tokenAmount) || 0),
        rewards: rewards
          .filter((reward) =>
            reward.kind === 'tokens'
              ? Number(reward.amount) > 0
              : Boolean(reward.name.trim()),
          )
          .map((reward, index) => ({
            id: reward.id,
            kind: reward.kind,
            name: reward.kind === 'tokens' ? 'Жетони' : reward.name.trim(),
            amount: reward.kind === 'tokens' ? Number(reward.amount) || 0 : 0,
            watch_minutes: Math.max(1, Number(reward.watch_minutes) || 1),
            icon: reward.icon || (reward.kind === 'tokens' ? DEFAULT_TOKEN_ICON : DEFAULT_REWARD_ICON),
            sort_order: index * 10 + 10,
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
  title={stream ? 'Редагувати стрим' : 'Новий стрим'}
  subtitle="Жетони та нагороди за перегляд"
  onclose={oncancel}
>
  <div class="form-grid">
    <div class="field">
      <label for="stream-start">Дата і час початку</label>
      <input id="stream-start" class="input" type="datetime-local" bind:value={startsAt} />
    </div>
    <div class="field">
      <label for="stream-end">Дата і час кінця</label>
      <input id="stream-end" class="input" type="datetime-local" bind:value={endsAt} />
    </div>

    <div class="field">
      <label for="stream-minutes">Хвилини перегляду</label>
      <input
        id="stream-minutes"
        class="input"
        type="number"
        min="10"
        max="360"
        step="10"
        bind:value={watchMinutes}
      />
    </div>

    <div class="field">
      <label for="stream-token-type">Тип жетонів</label>
      <div class="row">
        <img
          class="token-form-icon"
          src={selectedToken?.icon || DEFAULT_TOKEN_ICON}
          alt=""
        />
        <select id="stream-token-type" class="select inline" bind:value={tokenTypeId}>
          {#each tokenTypes as type (type.id)}
            <option value={type.id}>{type.name}</option>
          {:else}
            <option value={0}>Немає типів жетонів</option>
          {/each}
        </select>
        <input
          class="input"
          style="width: 84px"
          type="number"
          min="0"
          max="99"
          bind:value={tokenAmount}
          aria-label="Кількість жетонів"
        />
      </div>
    </div>

    <div class="field span-2">
      <label for="stream-url">Власне посилання на стрим</label>
      <div class="row">
        <input
          id="stream-url"
          class="input inline"
          type="url"
          bind:value={customUrl}
          placeholder="Залишайте порожнім, щоб використовувати глобальне"
        />
        <button class="icon-btn small" type="button" onclick={pasteUrl} title="Вставити з буфера">
          <Icon name="paste" size={15} />
        </button>
      </div>
    </div>

    <div class="field span-2">
      <div id="stream-milestones-label" class="field-label">Нагороди та жетони за часом</div>
      <div class="editor-list" role="group" aria-labelledby="stream-milestones-label">
        {#each rewards as reward, index (reward.key)}
          {#if reward.kind === 'tokens'}
            <div class="milestone-row">
              <input
                class="input"
                type="number"
                min="1"
                max={watchMinutes}
                bind:value={reward.watch_minutes}
                aria-label="Хвилини перегляду"
              />
              <div class="token-milestone-input">
                <img src={selectedToken?.icon || DEFAULT_TOKEN_ICON} alt="" />
                <input
                  class="input"
                  type="number"
                  min="1"
                  max="99"
                  bind:value={reward.amount}
                  aria-label="Додаткові жетони"
                />
              </div>
              <button class="icon-btn small" type="button" onclick={() => removeReward(index)} title="Видалити">
                <Icon name="trash" size={14} />
              </button>
            </div>
          {:else}
            <div class="milestone-row">
              <input
                class="input"
                type="number"
                min="1"
                max={watchMinutes}
                bind:value={reward.watch_minutes}
                aria-label="Хвилини перегляду"
              />
              <input class="input" bind:value={reward.name} placeholder="Наприклад, камуфляж" aria-label="Нагорода" />
              <button class="icon-btn small" type="button" onclick={() => removeReward(index)} title="Видалити">
                <Icon name="trash" size={14} />
              </button>
            </div>
          {/if}
        {:else}
          <div class="empty">Додаткових нагород і жетонів поки немає.</div>
        {/each}
        <div class="row milestone-actions">
          <button class="btn ghost" type="button" onclick={addReward}>
            <Icon name="plus" size={14} /> Додати нагороду
          </button>
          <button class="btn ghost" type="button" onclick={addTokens}>
            <Icon name="plus" size={14} /> Додати жетони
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
    <button class="btn ghost" type="button" onclick={oncancel}>Скасувати</button>
    <button class="btn primary" type="button" onclick={submit} disabled={saving}>
      <Icon name="save" size={15} />
      Зберегти
    </button>
  {/snippet}
</Drawer>
