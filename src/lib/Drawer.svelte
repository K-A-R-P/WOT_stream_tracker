<script lang="ts">
  import type { Snippet } from 'svelte';
  import { fade, fly } from 'svelte/transition';
  import Icon from './Icon.svelte';
  import { tooltip } from './tooltip';
  import { t } from './i18n.svelte';

  interface Props {
    title: string;
    subtitle?: string;
    onclose: () => void;
    children: Snippet;
    footer?: Snippet;
  }

  let { title, subtitle = '', onclose, children, footer }: Props = $props();

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') onclose();
  }
</script>

<svelte:window onkeydown={handleKeydown} />

<div
  class="drawer-backdrop"
  role="presentation"
  onclick={onclose}
  in:fade|global={{ duration: 160 }}
  out:fade|global={{ duration: 140 }}
></div>

<div
  class="drawer"
  role="dialog"
  aria-modal="true"
  aria-label={title}
  in:fly|global={{ x: 560, duration: 260, opacity: 1 }}
  out:fly|global={{ x: 560, duration: 200, opacity: 1 }}
>
  <div class="drawer-head">
    <div>
      <div class="drawer-kicker">{subtitle || t('Редагування')}</div>
      <h2 class="drawer-title display">{title}</h2>
    </div>
    <button class="ibtn" type="button" onclick={onclose} use:tooltip={t('Закрити (Esc)')}>
      <Icon name="close" size={15} />
    </button>
  </div>

  <div class="drawer-body scroll">
    {@render children()}
  </div>

  {#if footer}
    <div class="drawer-footer">
      {@render footer()}
    </div>
  {/if}
</div>
