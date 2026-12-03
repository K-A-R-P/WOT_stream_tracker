<script lang="ts">
  import { backOut } from 'svelte/easing';
  import { fly } from 'svelte/transition';

  interface Item {
    id: number;
    title: string;
    text: string;
    icon?: string;
  }
  interface Props {
    item: Item | null;
    animate: boolean;
  }

  let { item, animate }: Props = $props();

  const SPARKS = Array.from({ length: 20 }, (_, i) => {
    const angle = (i / 20) * Math.PI * 2 + (i % 2 ? 0.2 : 0);
    const dist = 90 + (i % 5) * 28;
    return {
      dx: Math.round(Math.cos(angle) * dist),
      dy: Math.round(Math.sin(angle) * dist * 0.6),
      delay: (i % 7) * 45,
      size: 3 + (i % 3),
    };
  });
</script>

{#if item}
  {#key item.id}
    <div
      class="ach-wrap"
      in:fly|global={{ y: -110, duration: animate ? 560 : 0, easing: backOut }}
      out:fly|global={{ y: -70, duration: animate ? 320 : 0 }}
    >
      <div class="ach">
        <div class="ach-icon">
          {#if item.icon}<img src={item.icon} alt="" />{:else}★{/if}
        </div>
        <div class="ach-body">
          <small>{item.title}</small>
          <b>{item.text}</b>
        </div>
        {#if animate}
          <div class="ach-sparks" aria-hidden="true">
            {#each SPARKS as spark}
              <i
                style={`--dx:${spark.dx}px;--dy:${spark.dy}px;--dl:${spark.delay}ms;--sz:${spark.size}px`}
              ></i>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  {/key}
{/if}
