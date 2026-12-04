<script lang="ts">
  import RewardsEditor from './RewardsEditor.svelte';
  import Icon from './Icon.svelte';
  import { rewardFlash } from './rewardFlash';
  import { pluralTokens } from './format';
  import type { RewardRow, TokenType } from './types';

  interface Props {
    rewards: RewardRow[];
    types: TokenType[];
    onchanged: () => Promise<void> | void;
  }

  let { rewards, types, onchanged }: Props = $props();

  let mode = $state<'overview' | 'edit'>('overview');
</script>

<div class="view-head">
  <div>
    <h2 class="display">Нагороди</h2>
    <p class="meta">Прогрес за жетонами та керування нагородами</p>
  </div>
  <div class="seg">
    <button class:on={mode === 'overview'} type="button" onclick={() => (mode = 'overview')}>Огляд</button>
    <button class:on={mode === 'edit'} type="button" onclick={() => (mode = 'edit')}>Редагувати</button>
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
              <span>{reward.name}</span>
            </div>
            <div class="sh-img" style={`background-image: url("${reward.icon}")`}></div>
            <div class="sh-foot">
              {#if reward.unlocked}<b class="unlocked-tag">Відкрито</b>{/if}
              {reward.collected} / {reward.cost}
            </div>
            <div class="sh-bar">
              <i style={`width:${Math.min(100, Math.round((Number(reward.collected) / reward.cost) * 100))}%`}></i>
            </div>
            {#if !reward.unlocked}
              {@const missing = Math.max(0, reward.cost - Number(reward.collected))}
              <div class="lock-hint">
                <i><Icon name="lock" size={18} /></i>
                <span>Не вистачає {missing} {pluralTokens(missing)}</span>
              </div>
            {/if}
          </div>
        {/each}
      </div>
    {:else}
      <div class="empty" style="padding: 40px 0">
        Нагород не додано.
        <button class="link-btn" type="button" onclick={() => (mode = 'edit')}>Додати</button>
      </div>
    {/if}
  {:else}
    <RewardsEditor {rewards} {types} onchange={onchanged} />
  {/if}
</div>
