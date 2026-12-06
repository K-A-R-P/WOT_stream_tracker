<script lang="ts">
  import Drawer from './Drawer.svelte';
  import Icon from './Icon.svelte';
  import { tooltip } from './tooltip';

  interface Props {
    nickname: string;
    onclose: () => void;
    onrecruit: () => void;
  }

  let { nickname, onclose, onrecruit }: Props = $props();
  let copied = $state(false);
  let timer: number | undefined;

  async function copy() {
    try {
      await navigator.clipboard.writeText(nickname);
      copied = true;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => (copied = false), 1600);
    } catch {
      copied = false;
    }
  }
</script>

<Drawer title="Дякую за гру!" subtitle="Подяка автору" onclose={onclose}>
  <div class="thanks-body">
    <img class="thanks-tank" src="/tank.svg" alt="" />
    <p class="thanks-text">Ви можете подякувати автору, подарувавши трохи золота або ставши рекрутом.</p>
    <div class="thanks-nick">
      <img src="/token-icons/festive_token.png" alt="" />
      <span>{nickname}</span>
      <button class="btn primary" type="button" onclick={() => void copy()} use:tooltip={'Скопіювати нік'}>
        <Icon name="copy" size={14} />
        {copied ? 'Скопійовано' : 'Скопіювати'}
      </button>
    </div>
    <p class="thanks-note">Нік зберігається в налаштуваннях</p>
  </div>

  {#snippet footer()}
    <button class="btn ghost" type="button" onclick={onclose}>Закрити</button>
    <button class="btn primary" type="button" onclick={onrecruit}>Стати рекрутом</button>
  {/snippet}
</Drawer>
