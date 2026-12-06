<script lang="ts">
  import Drawer from './Drawer.svelte';
  import Icon from './Icon.svelte';
  import { tooltip } from './tooltip';

  interface Props {
    onclose: () => void;
    onrecruit: () => void;
  }

  const NICK = 'MeTkuu_apTaBog';

  let { onclose, onrecruit }: Props = $props();
  let copied = $state(false);
  let timer: number | undefined;

  async function copy() {
    try {
      await navigator.clipboard.writeText(NICK);
      copied = true;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => (copied = false), 1600);
    } catch {
      copied = false;
    }
  }
</script>

<Drawer title="Дякую, що користуєшся" subtitle="Подяка автору" onclose={onclose}>
  <div class="thanks-body">
    <img class="thanks-tank" src="/tank.svg" alt="" />
    <p class="thanks-text">Трекер зібраний руками. Якщо він реально допомагає з Drops — підтримай автора золотом або стань рекрутом. Один клік, нуль зобов’язань.</p>
    <div class="thanks-nick">
      <svg class="thanks-nick-tank" viewBox="0 0 512 512" aria-hidden="true"><use href="#tankOutline" /></svg>
      <span>{NICK}</span>
      <button class="btn primary" type="button" onclick={() => void copy()} use:tooltip={'Скопіювати нік'}>
        <Icon name="copy" size={14} />
        {copied ? 'Скопійовано' : 'Скопіювати'}
      </button>
    </div>
  </div>

  {#snippet footer()}
    <button class="btn ghost" type="button" onclick={onclose}>Закрити</button>
    <button class="btn primary" type="button" onclick={onrecruit}>Стати рекрутом</button>
  {/snippet}
</Drawer>
