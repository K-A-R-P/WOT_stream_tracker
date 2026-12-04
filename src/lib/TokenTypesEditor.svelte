<script lang="ts">
  import Icon from './Icon.svelte';
  import { tooltip } from './tooltip';
  import { DEFAULT_TOKEN_ICON, deleteTokenType, saveTokenType } from './db';
  import type { TokenType, TokenTypeInput } from './types';

  interface Props {
    types: TokenType[];
    onchange: () => Promise<void> | void;
  }

  let { types, onchange }: Props = $props();

  type Draft = TokenTypeInput & { key: number };
  type IconOption = { src: string; label: string };

  const bundledIcons: IconOption[] = [
    { label: 'Звичайний жетон', src: '/token-icons/nt.png' },
    { label: 'Легенди натиску', src: '/token-icons/festive_token.png' },
    { label: 'Жахи WOT', src: '/token-icons/pumpkin_tokens.png' },
    { label: 'Нагорода', src: '/token-icons/prise.png' },
  ];

  // svelte-ignore state_referenced_locally
  let draft = $state<Draft[]>(types.map((type) => ({ ...type, key: type.id })));
  let nextKey = $state(10_000);
  let error = $state('');
  let saving = $state(false);
  let openPicker = $state<number | null>(null);

  // Усі доступні PNG: вбудовані та вже завантажені користувачем.
  const iconOptions = $derived.by<IconOption[]>(() => {
    const seen = new Set<string>();
    const options: IconOption[] = [];
    for (const icon of bundledIcons) {
      if (seen.has(icon.src)) continue;
      seen.add(icon.src);
      options.push(icon);
    }
    for (const item of draft) {
      if (!item.icon || seen.has(item.icon)) continue;
      seen.add(item.icon);
      options.push({ src: item.icon, label: 'Завантажене PNG' });
    }
    return options;
  });

  function add() {
    draft.push({
      key: nextKey++,
      name: 'Новий жетон',
      icon: DEFAULT_TOKEN_ICON,
      color: '#e8b84b',
      sort_order: draft.length * 10 + 10,
    });
  }

  async function remove(index: number) {
    const item = draft[index];
    if (item.id && !window.confirm(`Видалити тип «${item.name}»? Нагороди цього типу теж будуть видалені.`)) {
      return;
    }
    try {
      if (item.id) await deleteTokenType(item.id);
      draft.splice(index, 1);
      await onchange();
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
  }

  async function uploadIcon(index: number, event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    if (file.type !== 'image/png') {
      error = 'Для іконки жетона потрібен PNG-файл.';
      return;
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error ?? new Error('Не вдалося прочитати файл'));
        reader.readAsDataURL(file);
      });
      draft[index].icon = dataUrl;
      error = '';
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
  }

  function closePicker(event: PointerEvent) {
    const target = event.target as Element | null;
    if (!target?.closest('.token-editor')) openPicker = null;
  }

  async function save() {
    if (!draft.every((item) => item.name.trim())) {
      error = 'Кожен тип має мати назву.';
      return;
    }
    error = '';
    saving = true;
    try {
      for (let i = 0; i < draft.length; i++) {
        const item = draft[i];
        await saveTokenType({
          id: item.id,
          name: item.name.trim(),
          icon: item.icon || DEFAULT_TOKEN_ICON,
          color: item.color,
          sort_order: i * 10 + 10,
        });
      }
      await onchange();
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    } finally {
      saving = false;
    }
  }
</script>

<svelte:window onpointerdown={closePicker} />

<div class="form-grid single">
  <div class="editor-list">
    {#each draft as item, index (item.key)}
      <div class="editor-item token-editor">
        <div class="token-editor-main">
          <button
            class="token-pic"
            type="button"
            aria-label="Вибрати іконку жетона"
            aria-expanded={openPicker === index}
            use:tooltip={'Вибрати іконку'}
            onclick={() => (openPicker = openPicker === index ? null : index)}
          >
            <img src={item.icon || DEFAULT_TOKEN_ICON} alt="" />
          </button>
          <input class="input" bind:value={item.name} aria-label="Назва типу жетона" />
          <label class="btn ghost upload-btn" use:tooltip={'Завантажити власний PNG'}>
            <Icon name="plus" size={13} />
            PNG
            <input type="file" accept="image/png" onchange={(event) => uploadIcon(index, event)} />
          </label>
          <button class="icon-btn small" type="button" onclick={() => remove(index)} use:tooltip={'Видалити'}>
            <Icon name="trash" size={14} />
          </button>
        </div>

        {#if openPicker === index}
          <div class="token-popover" role="listbox" aria-label="Іконки жетонів">
            {#each iconOptions as icon (icon.src)}
              <button
                class="icon-option"
                class:selected={item.icon === icon.src}
                type="button"
                role="option"
                aria-selected={item.icon === icon.src}
                use:tooltip={icon.label}
                aria-label={icon.label}
                onclick={() => {
                  item.icon = icon.src;
                  openPicker = null;
                }}
              >
                <img src={icon.src} alt="" />
              </button>
            {/each}
          </div>
        {/if}
      </div>
    {:else}
      <div class="empty">Типів жетонів поки немає.</div>
    {/each}
  </div>

  {#if error}
    <div class="badge gold" style="justify-content: flex-start">
      <Icon name="warning" size={13} />
      {error}
    </div>
  {/if}

  <div class="row">
    <button class="btn ghost" type="button" onclick={add}>
      <Icon name="plus" size={15} />
      Додати тип
    </button>
    <button class="btn primary" type="button" onclick={save} disabled={saving}>
      <Icon name="save" size={15} />
      Зберегти
    </button>
  </div>
</div>
