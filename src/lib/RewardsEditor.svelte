<script lang="ts">
  import Icon from './Icon.svelte';
  import { tooltip } from './tooltip';
  import { DEFAULT_REWARD_ICON, DEFAULT_TOKEN_ICON, deleteReward, saveReward } from './db';
  import type { RewardRow, TokenType } from './types';
  import { t } from './i18n.svelte';

  interface Props {
    rewards: RewardRow[];
    types: TokenType[];
    onchange: () => Promise<void> | void;
  }

  let { rewards, types, onchange }: Props = $props();

  type Draft = {
    key: number;
    id?: number;
    token_type_id: number;
    name: string;
    cost: number;
    icon: string;
    expires_at: string;
  };

  // svelte-ignore state_referenced_locally
  let draft = $state<Draft[]>(
    rewards.map((reward) => ({
      key: reward.id,
      id: reward.id,
      token_type_id: reward.token_type_id,
      name: reward.name,
      cost: reward.cost,
      icon: reward.icon || DEFAULT_REWARD_ICON,
      expires_at: reward.expires_at ?? '',
    })),
  );
  let nextKey = $state(10_000);
  let error = $state('');
  let saving = $state(false);

  function add() {
    draft.push({
      key: nextKey++,
      token_type_id: types[0]?.id ?? 0,
      name: t('Нова нагорода'),
      cost: 10,
      icon: DEFAULT_REWARD_ICON,
      expires_at: '',
    });
  }

  async function remove(index: number) {
    const item = draft[index];
    if (item.id && !window.confirm(`${t('Видалити нагороду')} «${item.name}»?`)) return;
    try {
      if (item.id) await deleteReward(item.id);
      draft.splice(index, 1);
      await onchange();
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
  }

  async function uploadIcon(index: number, event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    if (file.type !== 'image/png') {
      error = t('Для іконки нагороди потрібен PNG-файл.');
      return;
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error ?? new Error(t('Не вдалося прочитати файл')));
        reader.readAsDataURL(file);
      });
      draft[index].icon = dataUrl;
      error = '';
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
  }

  async function save() {
    if (!types.length) {
      error = t('Спочатку додайте хоча б один тип жетона.');
      return;
    }
    if (!draft.every((item) => item.name.trim() && Number(item.cost) > 0)) {
      error = t('Нагорода має мати назву та вартість більше нуля.');
      return;
    }
    error = '';
    saving = true;
    try {
      for (let i = 0; i < draft.length; i++) {
        const item = draft[i];
        await saveReward({
          id: item.id,
          token_type_id: Number(item.token_type_id),
          name: item.name.trim(),
          cost: Number(item.cost),
          icon: item.icon || DEFAULT_REWARD_ICON,
          expires_at: item.expires_at.trim() || null,
          sort_order: i * 10 + 10,
        });
      }
      await onchange();
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    } finally {
      saving = false;
    }
  }
</script>

<div class="form-grid single">
  <p class="hint" style="text-align: left; margin: 0">
    {t('Іконка нагороди — PNG-зображення. Можна завантажити власний файл.')}
  </p>

  <div class="editor-list">
    {#each draft as item, index (item.key)}
      <div class="editor-item reward-editor">
        <div class="reward-icon-box">
          <img src={item.icon || DEFAULT_TOKEN_ICON} alt="" />
        </div>
        <input class="input" bind:value={item.name} aria-label={t('Назва нагороди')} />
        <select class="select" bind:value={item.token_type_id} aria-label={t('Тип жетонів')}>
          {#each types as type (type.id)}
            <option value={type.id}>{type.name}</option>
          {/each}
        </select>
        <input
          class="input"
          type="number"
          min="1"
          bind:value={item.cost}
          aria-label={t('Вартість')}
        />
        <input
          class="input"
          type="datetime-local"
          bind:value={item.expires_at}
          aria-label={t('Кінець дії нагороди')}
          use:tooltip={t('Після цього часу нагорода зникне')}
        />
        <label class="btn ghost upload-btn" use:tooltip={t('Завантажити PNG нагороди')}>
          <Icon name="plus" size={13} />
          PNG
          <input type="file" accept="image/png" onchange={(event) => uploadIcon(index, event)} />
        </label>
        <button class="icon-btn small" type="button" onclick={() => remove(index)} use:tooltip={t('Видалити')}>
          <Icon name="trash" size={14} />
        </button>
      </div>
    {:else}
      <div class="empty">{t('Нагород поки немає.')}</div>
    {/each}
  </div>

  {#if error}
    <div class="badge gold" style="justify-content: flex-start">
      <Icon name="warning" size={13} />
      {error}
    </div>
  {/if}

  <div class="row">
    <button class="btn ghost" type="button" onclick={add}>
      <Icon name="plus" size={15} />
      {t('Додати нагороду')}
    </button>
    <button class="btn primary" type="button" onclick={save} disabled={saving}>
      <Icon name="save" size={15} />
      {t('Зберегти')}
    </button>
  </div>
</div>
