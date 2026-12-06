<script lang="ts">
  import { tooltip } from './tooltip';
  import { t } from './i18n.svelte';

  interface Props {
    src: string;
    amount: number;
    label?: string;
    color?: string;
  }

  let { src, amount, label = t('Жетон'), color = 'var(--gold)' }: Props = $props();
</script>

<span class="chip" use:tooltip={label}>
  <img class="token-icon" src={src} alt="" />
  <strong style={color ? `color:${color}` : undefined}>{amount}</strong>
</span>

<style>
  .token-icon {
    width: 18px;
    height: 18px;
    aspect-ratio: 1 / 1;
    object-fit: contain;
    object-position: center;
    flex: 0 0 18px;
  }
</style>
