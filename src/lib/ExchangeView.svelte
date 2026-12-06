<script lang="ts">
  import Icon from './Icon.svelte';
  import { applyImport, buildPack, buildPlan, parsePack } from './pack';
  import type { ImportPlan, Pack } from './pack';
  import type { Snapshot } from './types';
  import { t } from './i18n.svelte';

  interface Props {
    snapshot: Snapshot;
    onchanged: () => Promise<void> | void;
  }

  let { snapshot, onchanged }: Props = $props();

  let exportTokens = $state(true);
  let exportRewards = $state(false);
  let exportStreams = $state(true);
  let updateExisting = $state(false);
  let fileName = $state('');
  let rawPack = $state<Pack | null>(null);
  let plan = $state<ImportPlan | null>(null);
  let warnings = $state<string[]>([]);
  let error = $state('');
  let message = $state('');
  let busy = $state(false);

  function download() {
    error = '';
    message = '';
    try {
      const pack = buildPack(snapshot, {
        tokenTypes: exportTokens,
        rewards: exportRewards,
        streams: exportStreams,
      });
      const blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `wot-stream-pack-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      message = `${t('Експортовано')}: ${pack.tokenTypes.length} ${t('типів жетонів')}, ${pack.rewards.length} ${t('нагород')}, ${pack.streams.length} ${t('стримів')}. ${t('Прогрес не включено.')}`;
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
  }

  function rebuild() {
    if (rawPack) plan = buildPlan(rawPack, snapshot, updateExisting, warnings);
  }

  async function chooseFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    error = '';
    message = '';
    plan = null;
    rawPack = null;
    warnings = [];
    fileName = file.name;
    try {
      const text = await file.text();
      const parsed = parsePack(text);
      rawPack = parsed.pack;
      warnings = parsed.warnings;
      plan = buildPlan(parsed.pack, snapshot, updateExisting, warnings);
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }
    input.value = '';
  }

  async function runImport() {
    if (!plan || busy) return;
    busy = true;
    error = '';
    message = '';
    try {
      await applyImport(plan);
      await onchanged();
      const c = plan.counts;
      message = `${t('Імпортовано')}: ${c.tokenTypesNew} ${t('нових')} ${t('типів')}, ${c.rewardsNew} ${t('нагород')}, ${c.streamsNew} ${t('стримів')}${c.streamsUpdated ? `, ${t('оновлено')} ${c.streamsUpdated}` : ''}.`;
      plan = null;
      rawPack = null;
      fileName = '';
      warnings = [];
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    } finally {
      busy = false;
    }
  }
</script>

<div class="exchange-grid">
  <section class="exchange-card">
    <h3 class="set-title">{t('Експорт')}</h3>
    <p class="hint">{t('Пакет містить тільки налаштування. Прогрес перегляду та події не експортуються.')}</p>
    <label class="check-row">
      <input type="checkbox" bind:checked={exportTokens} />
      <span>{t('Типи жетонів')}</span>
    </label>
    <label class="check-row">
      <input type="checkbox" bind:checked={exportRewards} />
      <span>{t('Нагороди')}</span>
    </label>
    <label class="check-row">
      <input type="checkbox" bind:checked={exportStreams} />
      <span>{t('Майбутні та поточні стріми')}</span>
    </label>
    <p class="hint">{t('Якщо вибрано нагороди або стріми, їхні типи жетонів додаються в пакет автоматично.')}</p>
    <button class="btn primary" type="button" onclick={download} disabled={!exportTokens && !exportRewards && !exportStreams}>
      <Icon name="save" size={15} />
      {t('Експортувати JSON')}
    </button>
  </section>

  <section class="exchange-card">
    <h3 class="set-title">{t('Імпорт')}</h3>
    <p class="hint">{t('Виберіть пакет .json від іншого користувача.')}</p>
    <label class="btn ghost file-btn">
      <Icon name="folder" size={15} />
      {t('Вибрати файл')}
      <input type="file" accept="application/json,.json" onchange={chooseFile} />
    </label>
    {#if fileName}<div class="exchange-file">{fileName}</div>{/if}

    {#if plan}
      <div class="exchange-preview">
        <b>{t('Знайдено:')}</b>
        {plan.counts.tokenTypes} {t('типів жетонів')} ({plan.counts.tokenTypesNew} {t('нових')}),
        {plan.counts.rewards} {t('нагород')} ({plan.counts.rewardsNew} {t('нових')}),
        {plan.counts.streams} {t('стримів')} ({plan.counts.streamsNew} {t('нових')}, {plan.counts.streamsSkipped} {t('вже є')}{plan.counts.streamsUpdated ? `, ${plan.counts.streamsUpdated} ${t('оновлено')}` : ''}).
      </div>
      {#if warnings.length}
        <div class="exchange-warnings">
          {#each warnings as warning}
            <div>· {warning}</div>
          {/each}
        </div>
      {/if}
      <label class="check-row">
        <input type="checkbox" bind:checked={updateExisting} onchange={rebuild} />
        <span>{t('Оновлювати існуючі стріми')}</span>
      </label>
      <button class="btn primary" type="button" onclick={() => void runImport()} disabled={busy}>
        <Icon name="check" size={15} />
        {busy ? t('Імпортую…') : t('Імпортувати')}
      </button>
    {/if}
  </section>
</div>

{#if error}<div class="badge gold" style="justify-content: flex-start"><Icon name="warning" size={13} /> {error}</div>{/if}
{#if message}<div class="badge green" style="justify-content: flex-start"><Icon name="check" size={13} /> {message}</div>{/if}
