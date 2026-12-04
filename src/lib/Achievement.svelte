<script lang="ts">
  import { backOut } from 'svelte/easing';
  import { fly } from 'svelte/transition';
  import { SPARKS } from './sparks';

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
