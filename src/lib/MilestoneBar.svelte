<script lang="ts">
  import { tooltip } from './tooltip';
  import { t } from './i18n.svelte';
  import type { StreamReward, StreamRow } from './types';
  import { createBarFx, type BarFx } from './barFx';
  import { rewardIconLabel } from './rewardIcons';

  interface Props {
    stream: StreamRow;
    watched: number;
    tokenSrc: (tokenTypeId: number) => string;
    /** Стрим зараз в ефірі: вмикає постріли, гільзи й уламки. */
    live?: boolean;
  }

  interface Node {
    id: number;
    min: number;
    label: string;
    icon: string;
    gold: boolean;
    reveal: number;
    done: boolean;
    next: boolean;
    start: boolean;
  }

  let { stream, watched, tokenSrc, live = false }: Props = $props();

  let ruler = $state<HTMLElement>();
  let progress = $state<HTMLElement>();
  let canvas = $state<HTMLCanvasElement>();
  let fx = $state.raw<BarFx>();

  let hitIds = $state<number[]>([]);
  let chippedIds = $state<number[]>([]);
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
      reveal: 1,
      done: watched > 0,
      next: false,
      start: true,
    },
    ...milestones.map((reward, index) => {
      const min = reward.watch_minutes;
      const prevMin = index > 0 ? milestones[index - 1].watch_minutes : 0;
      const iconLabel = rewardIconLabel(reward.icon);
      return {
        id: reward.id,
        min,
        label: reward.kind === 'tokens'
          ? `+${reward.amount} ${t('жетонів')}`
          : reward.name?.trim() || (iconLabel ? t(iconLabel) : t('Нагорода')),
        icon: reward.kind === 'tokens' ? tokenSrc(reward.token_type_id ?? 0) : reward.icon,
        gold: reward.kind === 'tokens',
        reveal:
          watched >= min
            ? 1
            : Math.max(0, Math.min(1, (watched - prevMin) / (min - prevMin || 1))),
        done: watched >= min,
        next: reward === nextMilestone,
        start: false,
      };
    }),
  ]);

  // Уламки й гільзи на canvas: «голова» шкали береться з реальної ширини заливки.
  $effect(() => {
    if (!canvas) return;
    const el = canvas;
    const f = createBarFx(el, () => {
      if (!progress) return null;
      const a = progress.getBoundingClientRect();
      const c = el.getBoundingClientRect();
      return { x: a.right - c.left, y: a.top + a.height / 2 - c.top };
    });
    const ro = new ResizeObserver(() => f.resize());
    ro.observe(el);
    fx = f;
    return () => {
      ro.disconnect();
      f.destroy();
      fx = undefined;
    };
  });

  const firing = $derived(live && fill < 100);
  $effect(() => {
    fx?.setLive(firing);
  });

  function hitAt(index: number, node: Node) {
    if (!ruler || !canvas || !fx) return;
    const r = ruler.getBoundingClientRect();
    const c = canvas.getBoundingClientRect();
    const x = r.left - c.left + (r.width * index) / milestones.length;
    const y = r.top + r.height / 2 - c.top;

    // Сам ефект іконки — у розмітці через hitIds, тут лише частинки на canvas.
    if (node.gold) fx.burst(x, y);
    else fx.combo(x, y);
    if (!node.gold && !chippedIds.includes(node.id)) {
      chippedIds = [...chippedIds, node.id];
    }
  }

  $effect(() => {
    const current = watched;
    for (const milestone of milestones) {
      if (prevWatched < milestone.watch_minutes && current >= milestone.watch_minutes) {
        const id = milestone.id;
        hitIds = [...hitIds, id];
        const index = milestones.indexOf(milestone) + 1;
        hitAt(index, nodes[index]);
        window.setTimeout(() => (hitIds = hitIds.filter((item) => item !== id)), 1200);
      }
    }
    prevWatched = current;
  });
</script>

<div class="milestone-bar" class:at-start={fill < 12} class:firing={firing}>
  {#if milestones.length}
    <div class="bar-scroll">
      <div class="bar-inner" style={`min-width:${Math.max(680, (milestones.length + 1) * 140)}px`}>
        <div class="ruler" bind:this={ruler}>
          <i class="progress" bind:this={progress} style={`width:${fill}%`}><b class="muzzle"></b></i>
        </div>
        {#each nodes as node, index (node.id)}
          <div
            class="node"
            class:start={node.start}
            class:done={node.done}
            class:next={node.next}
            class:hit={hitIds.includes(node.id)}
            style={`--pos:${index / milestones.length}; --gray:${((1 - node.reveal) * 0.7).toFixed(3)}; --bright:${(0.72 + node.reveal * 0.28).toFixed(3)}; --gray-token:${((1 - node.reveal) * 0.28).toFixed(3)}; --bright-token:${(0.82 + node.reveal * 0.18).toFixed(3)}`}
            use:tooltip={node.start ? t('Початок стриму') : `${node.min} ${t('хв')} · ${node.label}`}
          >
            <div class="prize-slot">
              {#if !node.start}
                <span
                  class="prize"
                  class:gold={node.gold}
                  class:chipped={chippedIds.includes(node.id)}
                  role="img"
                  aria-label={node.label}
                >
                  {#if node.icon}<img src={node.icon} alt="" />{/if}
                  {#if chippedIds.includes(node.id)}
                    <svg class="chip-crack" viewBox="0 0 40 40" aria-hidden="true">
                      <polyline points="22,0 25,4.6 29.4,3 32,9.4 37.2,11.4 40,18" fill="none" stroke="#4ec9a3" stroke-width="2" stroke-linejoin="round" />
                    </svg>
                  {/if}
                </span>
                {#if hitIds.includes(node.id) && !node.gold && node.icon}
                  <img class="prize-fly" src={node.icon} alt="" />
                  <svg class="chip-corner" viewBox="0 0 40 40" aria-hidden="true">
                    <polygon points="22,0 40,0 40,18 37.2,11.4 32,9.4 29.4,3 25,4.6" fill="#0f2a26" stroke="#4ec9a3" />
                  </svg>
                {/if}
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
        <div class="cursor-track">
          <svg class="cursor" style={`left:${fill}%`} viewBox="0 0 100 100" aria-hidden="true">
            <g class="aim-out"><circle cx="50" cy="50" r="30" /><path d="M50 9V24M50 76V91M9 50H24M76 50H91" /><circle class="dot" cx="50" cy="50" r="5" /></g>
            <g class="aim"><circle cx="50" cy="50" r="30" /><path d="M50 9V24M50 76V91M9 50H24M76 50H91" /><circle class="dot" cx="50" cy="50" r="5" /></g>
          </svg>
        </div>
        <canvas class="bar-fx" bind:this={canvas} aria-hidden="true"></canvas>
      </div>
    </div>
  {/if}
</div>
