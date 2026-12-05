<script lang="ts">
  import { tooltip } from './tooltip';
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

  const milestones = $derived(
    (stream.rewards ?? [])
      .filter((reward: StreamReward) => reward.watch_minutes > 0)
      .sort((a: StreamReward, b: StreamReward) => a.watch_minutes - b.watch_minutes),
  );
  const lastMinute = $derived(milestones.length ? milestones[milestones.length - 1].watch_minutes : 0);
  const nextMilestone = $derived(milestones.find((reward) => watched < reward.watch_minutes));
  const fill = $derived(
    lastMinute ? Math.min(100, Math.max(0, (watched / lastMinute) * 100)) : 0,
  );

  function iconOf(reward: StreamReward): string {
    return reward.kind === 'tokens' ? tokenSrc(reward.token_type_id ?? 0) : reward.icon;
  }

  function labelOf(reward: StreamReward): string {
    return reward.kind === 'tokens' ? `+${reward.amount} жетонів` : reward.name || 'Нагорода';
  }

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
      label: labelOf(reward),
      icon: iconOf(reward),
      gold: reward.kind === 'tokens',
      done: watched >= reward.watch_minutes,
      next: reward === nextMilestone,
      start: false,
    })),
  ]);
</script>

<div class="milestone-bar">
  {#if milestones.length}
    <div class="bar-scroll">
      <div
        class="bar-inner"
        style={`min-width:${Math.max(680, (milestones.length + 1) * 140)}px`}
      >
        <div class="bar-rail"><i class="bar-fill" style={`width:${fill}%`}></i></div>
        <div class="bar-nodes">
          {#each nodes as node (node.id)}
            <div
              class="bar-node"
              class:done={node.done}
              class:next={node.next}
              style={`--pos:${lastMinute ? node.min / lastMinute : 0}`}
              use:tooltip={node.start ? 'Початок стриму' : `${node.min} хв · ${node.label}`}
            >
              <div class="bar-card">
                {#if !node.start}
                  <span class="bar-prize">
                    {#if node.icon}<img src={node.icon} alt="" />{/if}
                    {#if node.gold}<b>{node.label}</b>{:else}<span class="bar-name">{node.label}</span>{/if}
                  </span>
                {/if}
              </div>
              <span class="bar-dot"></span>
              <span class="bar-time">{node.min} ХВ</span>
            </div>
          {/each}
        </div>
      </div>
    </div>
  {/if}
</div>
