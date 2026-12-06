<script lang="ts">
  import { tooltip } from './tooltip';
  import { t } from './i18n.svelte';
  import type { StreamReward, StreamRow } from './types';

  interface Props {
    stream: StreamRow;
    watched: number;
    tokenSrc: (tokenTypeId: number) => string;
  }

  interface Node {
    id: number;
    min: number;
    label: string;
    icon: string;
    gold: boolean;
    done: boolean;
    next: boolean;
    start: boolean;
  }

  let { stream, watched, tokenSrc }: Props = $props();

  let hitIds = $state<number[]>([]);
  // svelte-ignore state_referenced_locally
  let prevWatched = watched;

  const milestones = $derived(
    (stream.rewards ?? [])
      .filter((reward: StreamReward) => reward.watch_minutes > 0)
      .sort((a: StreamReward, b: StreamReward) => a.watch_minutes - b.watch_minutes),
  );
  const nextMilestone = $derived(milestones.find((reward) => watched < reward.watch_minutes));

  // Вузы стоять рівномірно, тому заливка рухається між ними по відрізках,
  // а не пропорційно загальному часу — інакше вона переїжджала б непройдені віхи.
  const fill = $derived.by(() => {
    const ms = milestones;
    if (!ms.length) return 0;
    if (watched >= ms[ms.length - 1].watch_minutes) return 100;
    let prevMin = 0;
    for (let i = 0; i < ms.length; i += 1) {
      const min = ms[i].watch_minutes;
      if (watched < min) {
        const part = (watched - prevMin) / (min - prevMin || 1);
        return ((i + part) / ms.length) * 100;
      }
      prevMin = min;
    }
    return 100;
  });

  const nodes = $derived<Node[]>([
    {
      id: 0,
      min: 0,
      label: '',
      icon: '',
      gold: false,
      done: watched > 0,
      next: false,
      start: true,
    },
    ...milestones.map((reward) => ({
      id: reward.id,
      min: reward.watch_minutes,
      label: reward.kind === 'tokens' ? `+${reward.amount} ${t('жетонів')}` : reward.name || t('Нагорода'),
      icon: reward.kind === 'tokens' ? tokenSrc(reward.token_type_id ?? 0) : reward.icon,
      gold: reward.kind === 'tokens',
      done: watched >= reward.watch_minutes,
      next: reward === nextMilestone,
      start: false,
    })),
  ]);

  $effect(() => {
    const current = watched;
    for (const milestone of milestones) {
      if (prevWatched < milestone.watch_minutes && current >= milestone.watch_minutes) {
        const id = milestone.id;
        hitIds = [...hitIds, id];
        window.setTimeout(() => (hitIds = hitIds.filter((item) => item !== id)), 750);
      }
    }
    prevWatched = current;
  });
</script>

<div class="milestone-bar" class:at-start={fill < 12}>
  {#if milestones.length}
    <div class="bar-scroll">
      <div class="bar-inner" style={`min-width:${Math.max(680, (milestones.length + 1) * 140)}px`}>
        <div class="ruler">
          <i class="progress" style={`width:max(0px, calc(${fill}% - 32px))`}></i>
          <svg class="cursor" style={`left:${fill}%`} viewBox="0 0 100 100" aria-hidden="true"><use href="#crosshairShape" /></svg>
        </div>
        {#each nodes as node, index (node.id)}
          <div
            class="node"
            class:start={node.start}
            class:done={node.done}
            class:next={node.next}
            class:hit={hitIds.includes(node.id)}
            style={`--pos:${index / milestones.length}`}
            use:tooltip={node.start ? t('Початок стриму') : `${node.min} ${t('хв')} · ${node.label}`}
          >
            <div class="prize-slot">
              {#if !node.start}
                <span class="prize">
                  {#if node.icon}<img src={node.icon} alt="" />{/if}
                  {#if node.gold}<b>{node.label}</b>{:else}<span class="name">{node.label}</span>{/if}
                </span>
              {/if}
            </div>
            {#if node.start}
              <div class="pt"><span class="dot"></span></div>
            {:else}
              <div class="tank-mark">
                <svg class="tank" viewBox="0 0 512 512" aria-hidden="true"><use href="#tankMark" /></svg>
                <svg class="tank-hole" viewBox="0 0 200 200" aria-hidden="true"><use href="#holeShape" /></svg>
              </div>
            {/if}
            <div class="lab">{node.min} {t('ХВ')}</div>
          </div>
        {/each}
      </div>
    </div>
  {/if}
</div>
