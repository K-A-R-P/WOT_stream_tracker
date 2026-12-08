<script lang="ts">
  import Icon from './Icon.svelte';
  import { tooltip } from './tooltip';
  import { DEFAULT_TOKEN_ICON, deleteStream, setWatched } from './db';
  import { formatDate, formatTime, parseLocal } from './format';
  import { isStreamClaimed } from './claimed';
  import { i18n, t } from './i18n.svelte';
  import type { MilestoneEvent, StreamRow, TokenType } from './types';

  interface Props {
    streams: StreamRow[];
    tokenTypes: TokenType[];
    hidePast: boolean;
    milestoneEvents: MilestoneEvent[];
    now: number;
    onedit: (stream: StreamRow) => void;
    onadd: () => void;
    onchanged: () => Promise<void> | void;
    onmessage: (text: string, kind?: 'success' | 'warn' | 'error') => void;
  }

  let {
    streams,
    tokenTypes,
    hidePast,
    milestoneEvents,
    now,
    onedit,
    onadd,
    onchanged,
    onmessage,
  }: Props = $props();

  const weekdays = $derived([t('Пн'), t('Вт'), t('Ср'), t('Чт'), t('Пт'), t('Сб'), t('Нд')]);

  function dayKey(ms: number): string {
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  const startOf = (s: StreamRow) => parseLocal(s.starts_at);
  const finishOf = (s: StreamRow) => {
    const explicit = s.ends_at ? parseLocal(s.ends_at) : Number.NaN;
    if (Number.isFinite(explicit)) return explicit;
    const milestoneMinutes = (s.rewards ?? []).reduce(
      (max, reward) => Math.max(max, reward.watch_minutes || 0),
      0,
    );
    const durationMinutes = Math.max(s.watch_minutes || 0, milestoneMinutes);
    return startOf(s) + durationMinutes * 60_000;
  };
  const isFullyClaimed = (s: StreamRow) => isStreamClaimed(s, milestoneEvents);

  const isLive = (s: StreamRow) => now >= startOf(s) && now <= finishOf(s);
  const isPast = (s: StreamRow) => finishOf(s) < now;

  const tokenById = $derived(new Map(tokenTypes.map((type) => [type.id, type])));
  const tokenSrc = (id: number) => tokenById.get(id)?.icon || DEFAULT_TOKEN_ICON;
  const streamHours = (s: StreamRow) => {
    const finish = finishOf(s);
    const start = startOf(s);
    if (!Number.isFinite(start) || !Number.isFinite(finish)) return 0;
    return Math.max(1, Math.round((finish - start) / 3_600_000));
  };
  const tokenMilestones = (s: StreamRow) =>
    s.rewards.filter((r) => r.kind === 'tokens').sort((a, b) => a.watch_minutes - b.watch_minutes);
  const rewardMilestones = (s: StreamRow) =>
    s.rewards.filter((r) => r.kind !== 'tokens').sort((a, b) => a.watch_minutes - b.watch_minutes);

  let selectedDate = $state<string | null>(null);
  const initial = new Date();
  let monthIndex = $state(initial.getFullYear() * 12 + initial.getMonth());
  let confirmId = $state<number | null>(null);
  let confirmTimer: number | undefined;

  const todayKey = $derived(dayKey(now));

  // Календар завжди показує всі стрими (позначки не зникають), навіть якщо минулі приховано в списку.
  const calendarStreams = $derived(streams);

  const cal = $derived.by(() => {
    const year = Math.floor(monthIndex / 12);
    const month = monthIndex % 12;
    const first = new Date(year, month, 1);
    const days = new Date(year, month + 1, 0).getDate();
    const offset = (first.getDay() + 6) % 7;
    const byDate = new Map<string, StreamRow[]>();
    const ongoingByDate = new Map<string, StreamRow[]>();
    for (const s of calendarStreams) {
      const key = s.starts_at.slice(0, 10);
      const list = byDate.get(key) ?? [];
      list.push(s);
      byDate.set(key, list);

      if (isFullyClaimed(s)) continue; // переглянутий стрим не позначає дні продовження
      const start = startOf(s);
      const finish = finishOf(s);
      if (!Number.isFinite(start) || !Number.isFinite(finish) || finish <= start) continue;
      const cursor = new Date(start);
      cursor.setHours(0, 0, 0, 0);
      cursor.setDate(cursor.getDate() + 1);
      const last = new Date(finish);
      last.setHours(0, 0, 0, 0);
      let guard = 0;
      while (cursor <= last && guard < 400) {
        const day = dayKey(cursor.getTime());
        const ongoing = ongoingByDate.get(day) ?? [];
        ongoing.push(s);
        ongoingByDate.set(day, ongoing);
        cursor.setDate(cursor.getDate() + 1);
        guard += 1;
      }
    }
    const cells: Array<{
      key: string;
      day: number | null;
      streams: StreamRow[];
      ongoing: StreamRow[];
    }> = [];
    for (let i = 0; i < offset; i++) {
      cells.push({ key: `pad-${i}`, day: null, streams: [], ongoing: [] });
    }
    for (let day = 1; day <= days; day++) {
      const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      cells.push({
        key,
        day,
        streams: byDate.get(key) ?? [],
        ongoing: byDate.get(key)?.length ? [] : ongoingByDate.get(key) ?? [],
      });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ key: `tail-${cells.length}`, day: null, streams: [], ongoing: [] });
    }
    return { cells, label: first.toLocaleDateString(i18n.lang === 'en' ? 'en-US' : 'uk-UA', { month: 'long', year: 'numeric' }) };
  });

  const filtered = $derived(
    selectedDate ? streams.filter((s) => s.starts_at.slice(0, 10) === selectedDate) : streams,
  );
  const upcoming = $derived(
    filtered
      .filter((s) => !isPast(s) && !(hidePast && !selectedDate && isFullyClaimed(s)))
      .sort((a, b) => startOf(a) - startOf(b)),
  );
  const past = $derived(
    hidePast && !selectedDate
      ? []
      : filtered.filter(isPast).sort((a, b) => startOf(b) - startOf(a)),
  );
  const total = $derived(upcoming.length + past.length);
  const nextId = $derived(upcoming[0]?.id ?? null);

  function jumpToday() {
    const d = new Date();
    monthIndex = d.getFullYear() * 12 + d.getMonth();
  }

  function pickDay(key: string) {
    selectedDate = selectedDate === key ? null : key;
  }

  let watchPrompt = $state<{ id: number; title: string; minutes: number } | null>(null);

  async function toggleWatched(stream: StreamRow) {
    try {
      if (stream.watched) {
        await setWatched(stream.id, false, 'manual', 0);
        onmessage(t('Позначку перегляду знято.'));
        await onchanged();
      } else {
        watchPrompt = {
          id: stream.id,
          title: formatDate(stream.starts_at),
          minutes: Math.max(0, Number(stream.watched_minutes) || 0),
        };
      }
    } catch (err) {
      onmessage(err instanceof Error ? err.message : String(err), 'error');
    }
  }

  async function saveWatchMinutes() {
    if (!watchPrompt) return;
    const entry = watchPrompt;
    try {
      const minutes = Math.max(0, Math.round(Number(entry.minutes) || 0));
      await setWatched(entry.id, true, 'manual', minutes);
      onmessage(`${t('Стрим позначено як переглянутий')}: ${minutes} ${t('хв')}.`);
      await onchanged();
      watchPrompt = null;
    } catch (err) {
      onmessage(err instanceof Error ? err.message : String(err), 'error');
    }
  }

  async function removeStream(stream: StreamRow) {
    if (confirmId !== stream.id) {
      confirmId = stream.id;
      window.clearTimeout(confirmTimer);
      confirmTimer = window.setTimeout(() => (confirmId = null), 3000);
      return;
    }
    window.clearTimeout(confirmTimer);
    confirmId = null;
    try {
      await deleteStream(stream.id);
      await onchanged();
      onmessage(t('Стрим видалено.'));
    } catch (err) {
      onmessage(err instanceof Error ? err.message : String(err), 'error');
    }
  }
</script>

{#snippet row(stream: StreamRow)}
  {@const live = isLive(stream) && !isFullyClaimed(stream)}
  <article class="srow" class:is-live={live} class:done={isFullyClaimed(stream) && !live} class:next={stream.id === nextId && !live}>
    <div class="srow-when">
      <b>
        <span class="row-date">{formatDate(stream.starts_at)}</span>
        {#if stream.ends_at}<span class="badge row-hours">{streamHours(stream)} {t('год')}</span>{/if}
      </b>
      <span>{formatTime(stream.starts_at)}</span>
    </div>

    <div class="srow-info">
      <div class="badges">
        {#each tokenMilestones(stream) as milestone, i (milestone.id)}
          <span class={`badge ${i === 0 ? 'badge-time' : 'badge-mile-time'}`}>{milestone.watch_minutes} {t('ХВ')}</span>
          <span class="badge badge-token">
            <img src={tokenSrc(milestone.token_type_id ?? 0)} alt="" />
            {milestone.amount}
          </span>
        {/each}
      </div>
      {#if rewardMilestones(stream).length}
        <div class="srow-extra">
          <span class="badge badge-extra">{rewardMilestones(stream)[0].watch_minutes} {t('ХВ')}</span>
          <span class="extra-text">{rewardMilestones(stream).map((r) => r.name).join(' · ')}</span>
        </div>
      {/if}
      {#if stream.note}<div class="srow-note">{stream.note}</div>{/if}
    </div>

    <div class="srow-state">
      {#if live}
        <span class="pill live">{t('В ефірі')}</span>
      {:else if isFullyClaimed(stream)}
        <span class="pill ok"><Icon name="check" size={11} /> {t('Переглянуто')}</span>
      {:else if isPast(stream) && (stream.watched_minutes ?? 0) > 0}
        <span class="pill warn">{t('Частково')}</span>
      {:else if isPast(stream)}
        <span class="pill warn">{t('Не відмічено')}</span>
      {:else}
        <span class="pill wait">{t('Очікує')}</span>
      {/if}
    </div>

    <div class="srow-actions">
      {#if startOf(stream) <= now}
        <button
          class="ibtn"
          type="button"
          use:tooltip={stream.watched ? t('Зняти позначку') : t('Позначити переглянутим')}
          onclick={() => void toggleWatched(stream)}
        >
          <Icon name={stream.watched ? 'refresh' : 'check'} size={14} />
        </button>
      {/if}
      <button class="ibtn" type="button" use:tooltip={t('Редагувати')} onclick={() => onedit(stream)}>
        <Icon name="pencil" size={14} />
      </button>
      <button
        class="ibtn"
        class:armed={confirmId === stream.id}
        type="button"
        use:tooltip={t('Видалити')}
        onclick={() => void removeStream(stream)}
      >
        {#if confirmId === stream.id}{t('Точно?')}{:else}<Icon name="trash" size={14} />{/if}
      </button>
    </div>
  </article>
{/snippet}

<div class="view-head">
  <div>
    <h2 class="display">{t('Розклад')}</h2>
    <p class="meta">{t('Календар і повний список стримів')}</p>
  </div>
  <button class="cta sm" type="button" onclick={onadd}><span>{t('+ Додати стрим')}</span></button>
</div>

<div class="sched">
  <aside class="panel cal">
    <div class="cal-head">
      <button class="cal-nav" type="button" use:tooltip={t('Попередній місяць')} onclick={() => (monthIndex -= 1)}>
        <span class="rotate-left"><Icon name="chevron" size={14} /></span>
      </button>
      <div class="cal-title display">{cal.label}</div>
      <button class="cal-nav" type="button" use:tooltip={t('Наступний місяць')} onclick={() => (monthIndex += 1)}>
        <Icon name="chevron" size={14} />
      </button>
    </div>

    <div class="cal-grid">
      {#each weekdays as weekday}
        <div class="cal-wd">{t(weekday)}</div>
      {/each}
      {#each cal.cells as cell (cell.key)}
        {#if cell.day === null}
          <div class="cal-day empty-day"></div>
        {:else}
          <button
            class="cal-day"
            class:has={cell.streams.length > 0}
            class:past={cell.streams.length > 0 && cell.streams.every((s) => isPast(s) || isFullyClaimed(s))}
            class:cont={cell.streams.length === 0 && cell.ongoing.length > 0}
            class:sel={cell.key === selectedDate}
            class:today={cell.key === todayKey}
            type="button"
            disabled={cell.streams.length === 0}
            use:tooltip={cell.streams.length
              ? `${t('Початок:')} ${cell.streams.map((s) => formatTime(s.starts_at)).join(', ')}`
              : cell.ongoing.length
                ? t('Триває стрим з попереднього дня')
                : ''}
            onclick={() => pickDay(cell.key)}
          >
            {cell.day}
            {#if cell.streams.length > 0}
              <i
                class="cal-dot"
                style={`background:${cell.key === selectedDate ? '#15171c' : cell.streams.some((s) => !isFullyClaimed(s)) ? '#e8b84b' : '#4ec9a3'}`}
              ></i>
            {:else if cell.ongoing.length > 0}
              <i class="cal-dot" style="background:#9a63ff"></i>
            {/if}
          </button>
        {/if}
      {/each}
    </div>

    <div class="cal-foot">
      <button class="link-btn" type="button" onclick={jumpToday}>{t('Сьогодні')}</button>
      <span class="cal-legend"><i style="background:#e8b84b"></i> {t('старт')} <i style="background:#9a63ff"></i> {t('триває')} <i style="background:#4ec9a3"></i> {t('готово')}</span>
    </div>
  </aside>

  <section class="panel list-panel">
    <div class="list-head">
      <div class="title" style="margin: 0">
        <span class="name">{selectedDate ? `${t('Стрими')} · ${formatDate(selectedDate)}` : t('Усі стрими')}</span>
        <span class="count">{total}</span>
      </div>
      {#if selectedDate}
        <button class="chip-x" type="button" onclick={() => (selectedDate = null)}>
          {t('Скинути дату')} <Icon name="close" size={11} />
        </button>
      {/if}
    </div>

    <div class="list-scroll scroll">
      {#if upcoming.length}
        <div class="group-cap">{t('Найближчі')}</div>
        <div class="srows">
          {#each upcoming as stream (stream.id)}
            {@render row(stream)}
          {/each}
        </div>
      {/if}

      {#if past.length}
        <div class="group-cap">{t('Минулі')}</div>
        <div class="srows">
          {#each past as stream (stream.id)}
            {@render row(stream)}
          {/each}
        </div>
      {/if}

      {#if !total}
        <div class="empty" style="padding: 40px 0">
          {#if selectedDate}
            {t('На цю дату стримів немає.')}
          {:else if hidePast && streams.length}
            {t('Майбутніх стримів немає. Минулі приховано в налаштуваннях.')}
          {:else}
            {t('Розклад порожній — додайте перший стрим.')}
          {/if}
        </div>
      {/if}
    </div>

    {#if hidePast}
      <div class="list-foot">{t('Минулі приховано · клік по даті в календарі покаже їх · змінюється в налаштуваннях')}</div>
    {/if}
  </section>

  {#if watchPrompt}
    <div class="watch-backdrop" role="presentation" onclick={() => (watchPrompt = null)}></div>
    <div class="watch-dialog" role="dialog" aria-modal="true" aria-label={t('Вказати хвилини перегляду')}>
      <div class="watch-head">
        <b>{t('Вказати хвилини перегляду')}</b>
        <small>{watchPrompt.title}</small>
      </div>
      <div class="watch-value">
        <input class="input" type="number" min="0" max="10000" bind:value={watchPrompt.minutes} />
        <span>{t('хв')}</span>
      </div>
      <div class="watch-quick">
        {#each [30, 60, 90] as minutes (minutes)}
          <button class="btn ghost" type="button" onclick={() => (watchPrompt!.minutes = minutes)}>{minutes} {t('хв')}</button>
        {/each}
        <button
          class="btn ghost"
          type="button"
          onclick={() => {
            const stream = streams.find((item) => item.id === watchPrompt?.id);
            if (stream) {
              watchPrompt!.minutes = Math.max(stream.watch_minutes, ...stream.rewards.map((r) => r.watch_minutes));
            }
          }}
        >{t('Все')}</button>
      </div>
      <div class="watch-actions">
        <button class="btn ghost" type="button" onclick={() => (watchPrompt = null)}>{t('Скасувати')}</button>
        <button class="btn primary" type="button" onclick={() => void saveWatchMinutes()}>{t('Зберегти')}</button>
      </div>
    </div>
  {/if}
</div>
