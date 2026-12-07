<script lang="ts">
  import RewardsEditor from './RewardsEditor.svelte';
  import Icon from './Icon.svelte';
  import { rewardFlash } from './rewardFlash';
  import { t } from './i18n.svelte';
  import { pluralTokens } from './i18n.svelte';
  import { rewardIconLabel } from './rewardIcons';
  import type { RewardRow, TokenType } from './types';

  interface Props {
    rewards: RewardRow[];
    types: TokenType[];
    onchanged: () => Promise<void> | void;
  }

  let { rewards, types, onchanged }: Props = $props();

  function rewardLabel(reward: RewardRow): string {
    const name = reward.name?.trim();
    if (name) return name;
    const iconLabel = rewardIconLabel(reward.icon);
    return iconLabel ? t(iconLabel) : t('Нагорода');
  }

  let mode = $state<'overview' | 'edit'>('overview');
</script>

<div class="view-head">
  <div>
    <h2 class="display">{t('Нагороди')}</h2>
    <p class="meta">{t('Прогрес за жетонами та керування нагородами')}</p>
  </div>
  <div class="seg">
    <button class:on={mode === 'overview'} type="button" onclick={() => (mode = 'overview')}>{t('Огляд')}</button>
    <button class:on={mode === 'edit'} type="button" onclick={() => (mode = 'edit')}>{t('Редагувати')}</button>
  </div>
</div>

<div class="panel view-body scroll">
  {#if mode === 'overview'}
    {#if rewards.length}
      <div class="rgrid">
        {#each rewards as reward (reward.id)}
          <div class="shot" class:unlocked={reward.unlocked} use:rewardFlash={{ id: reward.id, unlocked: reward.unlocked }}>
            <div class="sh-head">
              <img src={reward.token_icon} alt="" />
              <span>{rewardLabel(reward)}</span>
            </div>
            <div class="sh-img" style={`background-image: url("${reward.icon}")`}></div>
            <div class="sh-foot">
              {#if reward.unlocked}<b class="unlocked-tag">{t('Відкрито')}</b>{/if}
              {reward.collected} / {reward.cost}
            </div>
            <div class="sh-bar">
              <i style={`width:${Math.min(100, Math.round((Number(reward.collected) / reward.cost) * 100))}%`}></i>
            </div>
            {#if !reward.unlocked}
              {@const missing = Math.max(0, reward.cost - Number(reward.collected))}
              <div class="lock-hint">
                <i><Icon name="lock" size={18} /></i>
                <span>{t('Не вистачає')} {missing} {pluralTokens(missing)}</span>
              </div>
            {/if}
          </div>
        {/each}
      </div>
    {:else}
      <div class="empty" style="padding: 40px 0">
        {t('Нагород не додано.')}
        <button class="link-btn" type="button" onclick={() => (mode = 'edit')}>{t('Додати')}</button>
      </div>
    {/if}
  {:else}
    <RewardsEditor {rewards} {types} onchange={onchanged} />
  {/if}
</div>
