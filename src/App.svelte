<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { listen } from '@tauri-apps/api/event';
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import { fly } from 'svelte/transition';
  import Achievement from './lib/Achievement.svelte';
  import Icon from './lib/Icon.svelte';
  import MilestoneBar from './lib/MilestoneBar.svelte';
  import RewardsView from './lib/RewardsView.svelte';
  import ScheduleView from './lib/ScheduleView.svelte';
  import SettingsView from './lib/SettingsView.svelte';
  import StreamForm from './lib/StreamForm.svelte';
  import ThanksView from './lib/ThanksView.svelte';
  import { api } from './lib/api';
  import {
    DEFAULT_SETTINGS,
    DEFAULT_TOKEN_ICON,
    loadSnapshot,
    recordDailyOpen,
    recordEvent,
    recordMilestoneEvent,
    recoverViewingSessions,
    saveStream,
    setSetting,
    setWatched,
    startViewingSession,
    stopViewingSession,
    tickViewingSession,
  } from './lib/db';
  import { formatCountdown, formatDate, formatTime, parseLocal } from './lib/format';
  import { i18n, pluralTokens, t } from './lib/i18n.svelte';
  import type { Lang } from './lib/i18n.svelte';
  import { isStreamClaimed } from './lib/claimed';
  import { tilt } from './lib/tilt';
  import { tooltip } from './lib/tooltip';
  import { rewardFlash } from './lib/rewardFlash';
  import { buildNoticeImage } from './lib/notifyCard';
  import type { Snapshot, StreamInput, StreamRow } from './lib/types';

  type ToastKind = 'success' | 'warn' | 'error';
  interface Toast {
    id: number;
    kind: ToastKind;
    text: string;
  }

  let snapshot = $state<Snapshot | null>(null);
  let loading = $state(true);
  let error = $state('');
  let now = $state(Date.now());
  type View = 'home' | 'schedule' | 'rewards' | 'settings';
  const NAV: Array<{ id: View; label: string }> = $derived([
    { id: 'home', label: t('Головна') },
    { id: 'schedule', label: t('Розклад') },
    { id: 'rewards', label: t('Нагороди') },
    { id: 'settings', label: t('Налаштування') },
  ]);
  const DROPS_DIRECTORY_BASE = 'https://www.twitch.tv/directory/category/world-of-tanks';
  const DROPS_DIRECTORY_URL = `${DROPS_DIRECTORY_BASE}?tl=DropsEnabled`;
  let view = $state<View>('home');
  let showStreamForm = $state(false);
  let showThanks = $state(false);
  let langHit = $state<Lang | null>(null);
  let editingStream = $state<StreamRow | null>(null);
  let toasts = $state<Toast[]>([]);
  let rewardStep = $state(0);
  let rewardPaused = $state(false);
  let rewardNoTransition = $state(false);
  let filmWidth = $state(400);
  let upcomingStep = $state(0);
  let upcomingNoTransition = $state(false);
  let upcomingWidth = $state(800);
  let tokenIndex = $state(0);
  let tokenPulses = $state<{ id: number; delta: number }[]>([]);
  let tokenBump = $state(0);
  let tokenRipple = $state(false);
  let tokenRippleTimer: number | undefined;
  let pulseSeq = 0;
  let pulseTimers: number[] = [];
  const knownTotals = new Map<number, number>();
  const participantCache = new Map<number, { at: number; url: string | null }>();

  // Поточне джерело кожного автоматично відкритого стрима — для автопереключення.
  interface ActiveSource {
    url: string;
    checkedAt: number;
    switchedAt: number;
    switches: number;
  }
  let activeSources = $state<Record<number, ActiveSource>>({});
  const SOURCE_CHECK_MS = 30_000;
  const SWITCH_COOLDOWN_MS = 60_000;
  const MAX_SWITCHES = 4;
  let processing = false;
  let viewingStreamId = $state<number | null>(null);
  let toastSeq = 0;

  const settings = $derived(snapshot?.settings ?? DEFAULT_SETTINGS);
  $effect(() => {
    i18n.lang = settings.language ?? 'ua';
  });
  const streams = $derived(snapshot?.streams ?? []);
  const tokenTypes = $derived(snapshot?.tokenTypes ?? []);
  const tokenById = $derived(new Map(tokenTypes.map((type) => [type.id, type])));

  // Усі стрими, що зараз у ефірі (багатоденні вікна можуть перетинатися).
  const liveStreams = $derived(
    streams.filter((stream) => {
      const start = parseLocal(stream.starts_at);
      if (!Number.isFinite(start)) return false;
      const explicitEnd = stream.ends_at ? parseLocal(stream.ends_at) : Number.NaN;
      const milestoneMinutes = stream.rewards.reduce(
        (max, reward) => Math.max(max, reward.watch_minutes || 0),
        0,
      );
      const durationMinutes = Math.max(stream.watch_minutes || 0, milestoneMinutes);
      const finish = Number.isFinite(explicitEnd)
        ? explicitEnd
        : start + durationMinutes * 60_000;
      return now >= start && now <= finish;
    }),
  );
  const futureStreams = $derived(
    streams.filter((stream) => {
      if (!(parseLocal(stream.starts_at) > now)) return false;
      if (settings.hide_past_streams && isFullyClaimed(stream)) return false;
      return true;
    }),
  );
  // Герой головної: перший стрим у ефірі, з якого ще є що забрати (а не просто перший,
  // що потрапив у вікно — той може бути вже повністю забраний), потім найближчий майбутній.
  const activeLiveStream = $derived(
    liveStreams.find((stream) => !isFullyClaimed(stream)) ?? null,
  );
  const heroStream = $derived.by(() => {
    if (activeLiveStream) return activeLiveStream;
    const next = futureStreams.find((stream) => !isFullyClaimed(stream));
    if (next) return next;
    return liveStreams[0] ?? futureStreams[0] ?? null;
  });
  // «В ефірі» для головної — лише якщо саме герой зараз у ефірі.
  const liveStream = $derived.by(() => {
    const hero = heroStream;
    return hero && liveStreams.some((stream) => stream.id === hero.id) ? hero : null;
  });
  const heroIsLive = $derived(!!liveStream && liveStream.id === heroStream?.id);
  const heroSource = $derived(heroStream ? activeSources[heroStream.id]?.url ?? null : null);
  const heroSourceLabel = $derived(heroSource ? displayUrl(heroSource) : '');
  const upcomingPool = $derived(
    futureStreams.filter((stream) => stream.id !== heroStream?.id),
  );
  const upcomingCount = $derived(upcomingPool.length);
  const upcomingTrack = $derived([...upcomingPool, ...upcomingPool, ...upcomingPool]);
  const upcomingStepPx = $derived((upcomingWidth - 14) / 2 + 14);
  const heroCountdown = $derived(
    heroStream ? formatCountdown(parseLocal(heroStream.starts_at) - now) : '—',
  );
  const heroCountdownCaption = $derived(
    heroStream && liveStream && heroStream.id === liveStream.id
      ? t('стрим уже триває')
      : t('до початку стриму'),
  );
  const liveElapsedMin = $derived(liveStream ? effectiveMinutes(liveStream, now) : 0);
  const liveTarget = $derived.by(() => {
    if (!liveStream) return 0;
    const thresholds = [...new Set(
      liveStream.rewards
        .filter((reward) => (reward.watch_minutes || 0) > 0)
        .map((reward) => reward.watch_minutes),
    )].sort((a, b) => a - b);
    return thresholds.find((minutes) => liveElapsedMin < minutes) ??
      thresholds[thresholds.length - 1] ??
      0;
  });
  const liveProgress = $derived(liveTarget ? Math.min(1, liveElapsedMin / liveTarget) : 0);


  // ---------- Ефекти ----------
  const reduceMotion =
    typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const animOn = $derived((snapshot?.settings.animations ?? true) && !reduceMotion);

  $effect(() => {
    document.documentElement.classList.toggle('no-anim', !animOn);
    if (animOn) window.dispatchEvent(new Event('ui-resume'));
  });

  // Червона крапка в треї синхронна з тим, що герой показує «В ефірі».
  $effect(() => {
    const live = heroIsLive;
    void api.setTrayLive(live).catch(() => {
      // Команда недоступна поза Tauri.
    });
  });

  // Плавний перехід між екранами (View Transitions API, кросфейд); без підтримки — миттєво
  function go(next: View) {
    if (next === view) return;
    const doc = document as Document & {
      startViewTransition?: (callback: () => void | Promise<void>) => unknown;
    };
    if (!animOn || !doc.startViewTransition) {
      view = next;
      return;
    }
    doc.startViewTransition(async () => {
      view = next;
      await tick();
    });
  }

  async function setLanguage(lang: Lang) {
    langHit = lang;
    window.setTimeout(() => (langHit = null), 600);
    if (settings.language === lang) return;
    i18n.lang = lang;
    try {
      await setSetting('language', lang);
      await reload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    }
  }

  // Банер «нагорода доступна» + спалах кільця
  let achievement = $state<{ id: number; title: string; text: string; icon?: string } | null>(null);
  let achievementSeq = 0;
  let achievementTimer: number | undefined;
  let burst = $state(false);
  function showAchievement(title: string, text: string, icon?: string) {
    achievementSeq += 1;
    achievement = { id: achievementSeq, title, text, icon };
    window.clearTimeout(achievementTimer);
    achievementTimer = window.setTimeout(() => (achievement = null), 5200);
    burst = false;
    requestAnimationFrame(() => {
      burst = true;
      window.setTimeout(() => (burst = false), 1300);
    });
  }

  // Кільце: мітки на ободі, таймер усередині, піпси порогів
  const RING_R = 66;
  const TICKS = Array.from({ length: 60 }, (_, i) => {
    const major = i % 5 === 0;
    const angle = ((i * 6 - 90) * Math.PI) / 180;
    const r1 = major ? 72 : 74;
    return {
      i,
      major,
      x1: 80 + Math.cos(angle) * r1,
      y1: 80 + Math.sin(angle) * r1,
      x2: 80 + Math.cos(angle) * 78,
      y2: 80 + Math.sin(angle) * 78,
    };
  });
  const RING_LEN = 2 * Math.PI * RING_R;
  function clockHMS(totalSeconds: number, padHours = false): string {
    const sec = Math.max(0, Math.ceil(totalSeconds));
    const h = Math.floor(sec / 3600);
    const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
    const ss = String(sec % 60).padStart(2, '0');
    return h > 0 || padHours ? `${padHours ? String(h).padStart(2, '0') : h}:${m}:${ss}` : `${m}:${ss}`;
  }
  const ringDone = $derived(liveTarget > 0 && liveElapsedMin >= liveTarget);
  const recCode = $derived(
    liveStream ? clockHMS(Math.max(0, (now - parseLocal(liveStream.starts_at)) / 1000), true) : '',
  );

  const activeRewards = $derived(
    (snapshot?.rewards ?? []).filter(
      (reward) => !reward.expires_at || parseLocal(reward.expires_at) > now,
    ),
  );
  const rewardCount = $derived(activeRewards.length);
  const rewardTrack = $derived([...activeRewards, ...activeRewards, ...activeRewards]);
  const rewardStepPx = $derived((filmWidth - 10) / 2 + 10);
  const heroLabel = $derived(
    heroStream && liveStream && heroStream.id === liveStream.id
      ? t('Стрим триває')
      : futureStreams.length
        ? t('Найближчий стрим')
        : t('Останній стрим'),
  );
  const heroDateText = $derived(
    heroStream ? formatDate(heroStream.starts_at) : t('Розклад порожній'),
  );

  // У шапці показуємо лише ті жетони, для яких є стрими.
  const visibleTokenTypes = $derived.by(() => {
    const used = new Set(
      streams.flatMap((stream) =>
        stream.rewards
          .filter((reward) => reward.kind === 'tokens' && reward.token_type_id)
          .map((reward) => reward.token_type_id as number),
      ),
    );
    return tokenTypes.filter((type) => used.has(type.id));
  });
  const rotatingToken = $derived(
    visibleTokenTypes[Math.min(tokenIndex, Math.max(0, visibleTokenTypes.length - 1))] ?? null,
  );
  const tokenTotals = $derived.by(() => {
    const totals = new Map<number, { collected: number; planned: number }>();
    for (const type of visibleTokenTypes) {
      let collected = 0;
      let planned = 0;
      for (const stream of streams) {
        for (const reward of stream.rewards) {
          if (reward.kind !== 'tokens' || reward.token_type_id !== type.id) continue;
          planned += reward.amount;
          if (stream.watched && (stream.watched_minutes ?? 0) >= reward.watch_minutes) {
            collected += reward.amount;
          }
        }
      }
      totals.set(type.id, { collected, planned });
    }
    return totals;
  });
  const rotatingTotal = $derived(rotatingToken ? tokenTotals.get(rotatingToken.id) : null);

  // Коли жетонів стає більше — показуємо стрибок числа та летючий +N.
  $effect(() => {
    const totals = tokenTotals;
    const activeId = rotatingToken?.id ?? null;
    for (const [typeId, total] of totals) {
      const prev = knownTotals.get(typeId);
      knownTotals.set(typeId, total.collected);
      if (prev === undefined || total.collected <= prev) continue;
      if (!animOn || activeId !== typeId) continue;
      const delta = total.collected - prev;
      const id = ++pulseSeq;
      tokenPulses = [...tokenPulses, { id, delta }];
      tokenBump = id;
      tokenRipple = false;
      requestAnimationFrame(() => (tokenRipple = true));
      window.clearTimeout(tokenRippleTimer);
      tokenRippleTimer = window.setTimeout(() => (tokenRipple = false), 700);
      const timer = window.setTimeout(() => {
        tokenPulses = tokenPulses.filter((pulse) => pulse.id !== id);
        pulseTimers = pulseTimers.filter((pending) => pending !== timer);
      }, 1000);
      pulseTimers.push(timer);
    }
  });

  $effect(() => {
    if (rewardCount) rewardStep = rewardCount;
  });

  $effect(() => {
    if (upcomingCount) upcomingStep = upcomingCount;
  });

  function noTransitionThenRestore(setFlag: (value: boolean) => void) {
    setFlag(true);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => setFlag(false));
    });
  }

  function advanceRewards(delta: number) {
    if (rewardCount < 2) return;
    const next = rewardStep + delta;
    if (next >= rewardCount * 2) {
      noTransitionThenRestore((v) => (rewardNoTransition = v));
      rewardStep = rewardCount;
    } else if (next < rewardCount) {
      noTransitionThenRestore((v) => (rewardNoTransition = v));
      rewardStep = rewardCount * 2 - 1;
    } else {
      rewardStep = next;
    }
  }

  function advanceUpcoming(delta: number) {
    if (upcomingCount < 2) return;
    const next = upcomingStep + delta;
    if (next >= upcomingCount * 2) {
      noTransitionThenRestore((v) => (upcomingNoTransition = v));
      upcomingStep = upcomingCount;
    } else if (next < upcomingCount) {
      noTransitionThenRestore((v) => (upcomingNoTransition = v));
      upcomingStep = upcomingCount * 2 - 1;
    } else {
      upcomingStep = next;
    }
  }

  function tokenSrc(tokenTypeId: number): string {
    return tokenById.get(tokenTypeId)?.icon || DEFAULT_TOKEN_ICON;
  }

  function streamHours(stream: StreamRow): number {
    const start = parseLocal(stream.starts_at);
    const explicitEnd = stream.ends_at ? parseLocal(stream.ends_at) : Number.NaN;
    const finish = Number.isFinite(explicitEnd)
      ? explicitEnd
      : start + stream.watch_minutes * 60_000;
    if (!Number.isFinite(start) || !Number.isFinite(finish)) return 0;
    return Math.max(1, Math.round((finish - start) / 3_600_000));
  }

  function rewardMilestones(stream: StreamRow) {
    return stream.rewards.filter((reward) => reward.kind !== 'tokens');
  }

  function tokenMilestones(stream: StreamRow) {
    return stream.rewards
      .filter((reward) => reward.kind === 'tokens')
      .sort((a, b) => a.watch_minutes - b.watch_minutes);
  }

  function unclaimedRewards(stream: StreamRow, current: Snapshot) {
    return stream.rewards.filter(
      (reward) =>
        reward.watch_minutes > 0 &&
        !current.milestoneEvents.some(
          (event) => event.stream_id === stream.id && event.milestone_id === reward.id,
        ),
    );
  }

  // Хвилини перегляду: збережені + поточна відкрита сесія (так само рахує кільце).
  function effectiveMinutes(stream: StreamRow, at: number): number {
    const base = Math.max(0, stream.watched_minutes ?? 0);
    if (!stream.viewing_started_ms || !stream.last_tick_ms) return base;
    const delta = at - stream.last_tick_ms;
    // Сесія без тіків понад 3 хв (сон/закритий застосунок) не рахується — як і в базі.
    if (delta > 180_000) return base;
    return base + Math.max(0, delta / 60_000);
  }

  function needsAttention(stream: StreamRow, current: Snapshot): boolean {
    return !stream.watched || unclaimedRewards(stream, current).length > 0;
  }

  function nextViewingTarget(stream: StreamRow, current: Snapshot): number | null {
    const unclaimed = unclaimedRewards(stream, current).sort(
      (a, b) => a.watch_minutes - b.watch_minutes,
    );
    return unclaimed.length ? unclaimed[0].watch_minutes : null;
  }

  function isFullyClaimed(stream: StreamRow): boolean {
    return isStreamClaimed(stream, snapshot?.milestoneEvents ?? []);
  }

  function extraRewardsMinutes(stream: StreamRow): number {
    return rewardMilestones(stream).sort((a, b) => a.watch_minutes - b.watch_minutes)[0]?.watch_minutes ?? 0;
  }

  function extraRewardsSummary(stream: StreamRow): string {
    return rewardMilestones(stream)
      .sort((a, b) => a.watch_minutes - b.watch_minutes)
      .map((reward) => reward.name)
      .join(' · ');
  }

  function pushToast(text: string, kind: ToastKind = 'success') {
    const id = ++toastSeq;
    toasts.push({ id, kind, text });
    window.setTimeout(() => {
      toasts = toasts.filter((toast) => toast.id !== id);
    }, 6000);
  }

  async function reload() {
    try {
      snapshot = await loadSnapshot();
      try {
        await api.setMinimizeToTray(snapshot.settings.minimize_to_tray);
      } catch {
        // Команда недоступна только вне Tauri.
      }
      error = '';
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
      pushToast(`${t('Помилка завантаження даних')}: ${error}`, 'error');
    } finally {
      loading = false;
    }
  }

  // Повертає каталог із ?tl=DropsEnabled, якщо це саме catalog World of Tanks
  // (з параметром або без нього). Для всіх інших посилань — null.
  function dropsDirectoryUrl(url: string): string | null {
    try {
      const value = new URL(url);
      const expected = new URL(DROPS_DIRECTORY_URL);
      if (
        value.protocol !== expected.protocol ||
        value.hostname !== expected.hostname ||
        value.pathname !== expected.pathname
      ) {
        return null;
      }
      if (value.search === '' || value.search === '?tl=DropsEnabled') return DROPS_DIRECTORY_URL;
      return null;
    } catch {
      return url === DROPS_DIRECTORY_BASE || url === DROPS_DIRECTORY_URL
        ? DROPS_DIRECTORY_URL
        : null;
    }
  }

  // Адреса без схеми — компактний вигляд для hero.
  function displayUrl(url: string): string {
    try {
      const parsed = new URL(url);
      return `${parsed.host}${parsed.pathname.replace(/\/$/, '')}${parsed.search}`;
    } catch {
      return url.replace(/^https?:\/\//, '').replace(/\/$/, '');
    }
  }

  // Повертає фактично відкриту адресу (каталог Drops замінюється на живий стрим).
  async function openLink(url: string | null | undefined, streamId: number | null = null): Promise<string | null> {
    if (!url) return null;
    let target = url;

    const dropsUrl = dropsDirectoryUrl(url);
    if (dropsUrl) {
      target = dropsUrl;
      try {
        const liveUrl = await api.resolveDropsStream();
        if (liveUrl) {
          target = liveUrl;
        } else {
          pushToast(t('Активний drops-стрим не знайдено — відкрито каталог.'), 'warn');
        }
      } catch (err) {
        pushToast(err instanceof Error ? err.message : String(err), 'warn');
      }
    }

    try {
      await api.openUrl(target);
      if (streamId !== null) {
        viewingStreamId = streamId;
        await startViewingSession(streamId);
      }
      return target;
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
      return null;
    }
  }

  // Адреса, яку відкрив би openLink, але без самого відкриття.
  async function resolveLinkTarget(url: string): Promise<string | null> {
    const dropsUrl = dropsDirectoryUrl(url);
    if (!dropsUrl) return url;
    try {
      return (await api.resolveDropsStream()) ?? dropsUrl;
    } catch {
      return dropsUrl;
    }
  }

  let lastEventSoundAt = 0;
  async function play(kind: 'start' | 'finish' | 'milestone' | 'hover', enabled: boolean) {
    if (!enabled) return;
    if (kind === 'hover') {
      // Windows PlaySound грає один звук за раз: не обриваємо сповіщення наведенням.
      if (Date.now() - lastEventSoundAt < 3000) return;
    } else {
      lastEventSoundAt = Date.now();
    }
    try {
      await api.playSound(kind);
    } catch {
      // Звук не должен ломать работу приложения.
    }
  }

  // Якщо у стрима є список учасників — перевіряємо тільки його й беремо першого онлайн.
  // Інакше працює звичайна логіка: custom_url або глобальне посилання.
  async function streamSource(stream: StreamRow, fallback: string): Promise<string | null> {
    const urls = (stream.participant_urls ?? '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (!urls.length) return fallback;

    const cached = participantCache.get(stream.id);
    if (cached && Date.now() - cached.at < 30_000) return cached.url;

    try {
      const statuses = await api.checkParticipants(urls);
      const url = statuses.find((item) => item.online)?.url ?? null;
      participantCache.set(stream.id, { at: Date.now(), url });
      return url;
    } catch {
      return null;
    }
  }

  function participantUrls(stream: StreamRow): string[] {
    return (stream.participant_urls ?? '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
  }

  async function onlineStatuses(urls: string[]): Promise<Map<string, boolean>> {
    try {
      const statuses = await api.checkParticipants(urls);
      return new Map(statuses.map((item) => [item.url, item.online]));
    } catch {
      return new Map();
    }
  }

  // Чи потрібно переключитися з поточного джерела.
  async function sourceIsStale(url: string): Promise<boolean> {
    if (dropsDirectoryUrl(url)) {
      // Коли каталог був порожнім, пізніше в ньому може з'явитися живий стрим.
      try {
        return Boolean(await api.resolveDropsStream());
      } catch {
        return false;
      }
    }
    try {
      const statuses = await api.checkParticipants([url]);
      // Якщо Twitch не відповів — вважаємо джерело живим, щоб не відкривати зайві вкладки.
      return statuses.some((item) => item.url === url && !item.online);
    } catch {
      return false;
    }
  }

  async function nextSource(
    stream: StreamRow,
    fallback: string,
    exclude: string,
  ): Promise<string | null> {
    const urls = participantUrls(stream);
    if (urls.length) {
      const statuses = await onlineStatuses(urls);
      return urls.find((url) => url !== exclude && statuses.get(url)) ?? null;
    }
    if (dropsDirectoryUrl(exclude)) {
      try {
        return (await api.resolveDropsStream()) ?? null;
      } catch {
        return null;
      }
    }
    for (const candidate of [stream.custom_url, fallback]) {
      if (!candidate || candidate === exclude) continue;
      const target = await resolveLinkTarget(candidate);
      if (target && target !== exclude) return target;
    }
    return null;
  }

  // Якщо відкритий учасник/стрим вийшов з ефіру — відкриваємо наступного онлайн.
  async function checkAutoSwitch(
    stream: StreamRow,
    current: Snapshot,
    stamp: number,
    start: number,
    finish: number,
  ): Promise<boolean> {
    const active = activeSources[stream.id];
    if (!active || !current.settings.auto_open_stream || viewingStreamId !== stream.id) return false;
    if (stamp < start || stamp >= finish) return false;
    if (stamp - active.checkedAt < SOURCE_CHECK_MS) return false;
    active.checkedAt = stamp;

    if (!(await sourceIsStale(active.url))) return false;
    if (active.switches >= MAX_SWITCHES || stamp - active.switchedAt < SWITCH_COOLDOWN_MS) {
      return false;
    }

    const next = await nextSource(
      stream,
      stream.custom_url || current.settings.stream_url,
      active.url,
    );
    if (!next || next === active.url) return false;

    const opened = await openLink(next, stream.id);
    if (!opened) return false;
    activeSources[stream.id] = {
      url: opened,
      checkedAt: stamp,
      switchedAt: stamp,
      switches: active.switches + 1,
    };
    participantCache.delete(stream.id);
    pushToast(
      participantUrls(stream).length
        ? t('Учасник вийшов з ефіру — відкрито наступного.')
        : t('Стрим вийшов з ефіру — відкрито наступного.'),
      'warn',
    );
    return true;
  }

  async function processSchedule() {
    const current = snapshot;
    if (!current || processing) return;
    processing = true;
    const stamp = Date.now();
    let changed = false;
    const today = new Date(stamp - new Date().getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 10);

    try {
      for (const stream of current.streams) {
        const start = parseLocal(stream.starts_at);
        if (!Number.isFinite(start)) continue;
        const explicitEnd = stream.ends_at ? parseLocal(stream.ends_at) : Number.NaN;
        const milestoneMinutes = stream.rewards.reduce(
          (max, reward) => Math.max(max, reward.watch_minutes || 0),
          0,
        );
        const durationMinutes = Math.max(stream.watch_minutes || 0, milestoneMinutes);
        const finish = Number.isFinite(explicitEnd)
          ? explicitEnd
          : start + durationMinutes * 60_000;
        const hasEvent = (kind: 'opened' | 'completed_notified') =>
          current.events.some((event) => event.stream_id === stream.id && event.kind === kind);
        const unclaimed = unclaimedRewards(stream, current);

        // Після перезапуску відновлюємо адресу вже відкритого стрима для підпису в hero.
        if (
          hasEvent('opened') &&
          !activeSources[stream.id] &&
          stamp >= start &&
          stamp < finish
        ) {
          const source = await streamSource(stream, stream.custom_url || current.settings.stream_url);
          if (source) {
            // Показуємо адресу одразу, а уточнення живого стрима з каталогу — у фоновому запиті.
            activeSources[stream.id] = {
              url: source,
              checkedAt: stamp,
              switchedAt: 0,
              switches: 0,
            };
            void resolveLinkTarget(source).then((resolved) => {
              if (resolved && activeSources[stream.id]?.url === source) {
                activeSources[stream.id] = {
                  url: resolved,
                  checkedAt: stamp,
                  switchedAt: 0,
                  switches: 0,
                };
              }
            });
          }
        }

        if (
          current.settings.auto_open_stream &&
          !hasEvent('opened') &&
          stamp >= start &&
          stamp < finish &&
          (!stream.watched || unclaimed.length > 0)
        ) {
          const source = await streamSource(stream, stream.custom_url || current.settings.stream_url);
          if (source) {
            const opened = await openLink(source, stream.id);
            if (opened) {
              activeSources[stream.id] = {
                url: opened,
                checkedAt: stamp,
                switchedAt: 0,
                switches: 0,
              };
              await recordEvent(stream.id, 'opened');
              current.events.push({ stream_id: stream.id, kind: 'opened' });
              changed = true;
              await play('start', current.settings.play_event_sounds);
              pushToast(t('Стрим розпочався. Посилання відкрито у браузері.'), 'warn');
            }
          }
        }

        // Багатоденні стрими: якщо є непереглянуті хвилини або незабрані нагороди
        // і день уже не стартовий, відкриваємо стрим повторно один раз на день.
        if (
          current.settings.auto_open_stream &&
          (!stream.watched || unclaimed.length > 0) &&
          stamp > start &&
          stamp < finish &&
          today !== stream.starts_at.slice(0, 10) &&
          !current.dailyOpenEvents.some(
            (event) => event.stream_id === stream.id && event.day === today,
          )
        ) {
          const source = await streamSource(stream, stream.custom_url || current.settings.stream_url);
          if (source) {
            const opened = await openLink(source, stream.id);
            if (opened) {
              activeSources[stream.id] = {
                url: opened,
                checkedAt: stamp,
                switchedAt: 0,
                switches: 0,
              };
              await recordDailyOpen(stream.id, today);
              current.dailyOpenEvents.push({ stream_id: stream.id, day: today });
              changed = true;
              await play('start', current.settings.play_event_sounds);
              pushToast(t('Стрим ще триває — відкрито повторно.'), 'warn');
            }
          }
        }

        if (
          current.settings.auto_open_stream &&
          viewingStreamId !== stream.id &&
          needsAttention(stream, current) &&
          stamp > start &&
          stamp < finish &&
          !current.dailyOpenEvents.some((event) => event.stream_id === stream.id && event.day === today)
        ) {
          const target = nextViewingTarget(stream, current);
          const remainingMinutes = (finish - stamp) / 60_000;
          const watchedMinutes = stream.watched_minutes ?? 0;
          const neededMinutes = target ? Math.max(0, target - watchedMinutes) : 0;
          if (target && neededMinutes > 0 && remainingMinutes >= neededMinutes) {
            const source = await streamSource(stream, stream.custom_url || current.settings.stream_url);
            if (source) {
              const opened = await openLink(source, stream.id);
              if (opened) {
                activeSources[stream.id] = {
                  url: opened,
                  checkedAt: stamp,
                  switchedAt: 0,
                  switches: 0,
                };
                await recordDailyOpen(stream.id, today);
                current.dailyOpenEvents.push({ stream_id: stream.id, day: today });
                changed = true;
                pushToast(t('Стрим відновлено для отримання нагород.'), 'warn');
              }
            }
          }
        }

        // Поточне джерело могло завершитися раніше вікна стриму — переключаємося на онлайн.
        await checkAutoSwitch(stream, current, stamp, start, finish);

        if (
          current.settings.auto_mark_watched &&
          stream.watched_source !== 'manual' &&
          !hasEvent('completed_notified') &&
          stamp >= finish
        ) {
          // Дробову частину хвилини з відкритої сесії теж враховуємо (інакше 14.9 хв ≠ «15»).
          const effective = effectiveMinutes(stream, stamp);
          if (viewingStreamId === stream.id) {
            await stopViewingSession(stream.id);
            viewingStreamId = null;
          }
          const watchedMinutes = Math.max(
            0,
            Math.round(Math.max(effective, stream.watched_minutes ?? 0)),
          );
          stream.viewing_started_ms = null;
          stream.last_tick_ms = null;
          await setWatched(stream.id, true, 'auto', watchedMinutes);
          await recordEvent(stream.id, 'completed_notified');
          current.events.push({ stream_id: stream.id, kind: 'completed_notified' });
          stream.watched = watchedMinutes > 0;
          stream.watched_minutes = watchedMinutes;
          changed = true;
          await play('finish', current.settings.play_event_sounds);
          try {
            await api.notify(t('Стрім завершено'), t('Не забудь забрати Drops'));
          } catch {
            // Системні сповіщення можуть бути вимкнені користувачем.
          }
          pushToast(t('Стрим завершено. Не забудьте забрати Drops.'), 'success');
        }

        const minutesNow = effectiveMinutes(stream, stamp);
        // Тихо фіксуємо лише давно завершені стріми — ручна позначка теж має сповіщати про нагороду.
        const quiet = stamp > finish + 600_000;

        for (const milestone of stream.rewards) {
          if (milestone.watch_minutes <= 0) continue;
          if (minutesNow < milestone.watch_minutes) continue;
          if (
            current.milestoneEvents.some(
              (event) => event.stream_id === stream.id && event.milestone_id === milestone.id,
            )
          ) {
            continue;
          }
          await recordMilestoneEvent(stream.id, milestone.id);
          current.milestoneEvents.push({ stream_id: stream.id, milestone_id: milestone.id });
          changed = true;
          if (quiet) continue;
          await play('milestone', current.settings.play_event_sounds);
          const label = milestone.kind === 'tokens'
            ? `+${milestone.amount} ${t('жетонів')}`
            : milestone.name;
          try {
            const image = await buildNoticeImage({
              title: t('Нагорода за перегляд'),
              caption: milestone.kind === 'tokens' ? t('жетонів') : label,
              count: milestone.amount ?? 0,
              icon: milestone.kind === 'tokens' ? tokenSrc(milestone.token_type_id ?? 0) : milestone.icon,
              kind: milestone.kind,
            });
            if (image) {
              await api.notifyRich(t('Нагорода за перегляд'), label, image, t('Нагорода доступна'));
            } else {
              await api.notify(t('Нагорода за перегляд'), label);
            }
          } catch {
            // Системні сповіщення можуть бути вимкнені користувачем.
          }
          pushToast(`${t('Час перегляду')} ${milestone.watch_minutes} ${t('хв')}: ${label}`, 'success');
          showAchievement(t('Нагорода доступна'), label, milestone.kind === 'tokens' ? tokenSrc(milestone.token_type_id ?? 0) : undefined);
        }
      }

      if (changed) await reload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      processing = false;
    }
  }

  async function openStream(stream: StreamRow) {
    const opened = await openLink(stream.custom_url || settings.stream_url, stream.id);
    if (opened) {
      activeSources[stream.id] = {
        url: opened,
        checkedAt: Date.now(),
        switchedAt: 0,
        switches: 0,
      };
    }
  }

  function openNewStream() {
    editingStream = null;
    showStreamForm = true;
  }

  function editStream(stream: StreamRow) {
    editingStream = stream;
    showStreamForm = true;
  }

  async function saveStreamFromForm(input: StreamInput) {
    await saveStream(input);
    showStreamForm = false;
    await reload();
    pushToast(input.id ? t('Стрим оновлено.') : t('Стрим додано.'));
  }

  onMount(() => {
    let unlisten: (() => void) | undefined;
    const particleHost = document.getElementById('particles');
    if (particleHost && animOn && !particleHost.childElementCount) {
      for (let i = 0; i < 18; i += 1) {
        const p = document.createElement('div');
        p.className = 'particle';
        p.style.left = `${Math.random() * 100}%`;
        p.style.animationDuration = `${8 + Math.random() * 14}s`;
        p.style.animationDelay = `${Math.random() * 12}s`;
        const size = 1.5 + Math.random() * 2.5;
        p.style.width = `${size}px`;
        p.style.height = `${size}px`;
        particleHost.appendChild(p);
      }
    }
    const clockTimer = window.setInterval(() => {
      now = Date.now();
    }, 1000);
    const scheduleTimer = window.setInterval(() => {
      void processSchedule();
    }, 5000);
    const tokenTimer = window.setInterval(() => {
      if (visibleTokenTypes.length > 1) {
        tokenIndex = (tokenIndex + 1) % visibleTokenTypes.length;
      }
    }, 3500);
    const streamTimer = window.setInterval(() => {
      advanceUpcoming(1);
    }, 5000);
    const rewardTimer = window.setInterval(() => {
      if (!rewardPaused) advanceRewards(1);
    }, 6000);

    void listen<string>('navigate', (event) => {
      if (event.payload === 'settings') go('settings');
    })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {
        // Подія трею недоступна у режимі розробки в браузері.
      });

    const wakeHandler = () => {
      void processSchedule();
    };
    document.addEventListener('visibilitychange', wakeHandler);
    window.addEventListener('focus', wakeHandler);

    // Вікно сховане в трей або згорнуте: ставимо анімації на паузу (клас html.paused), щоб інтерфейс нічого не малював.
    let uiPaused = false;
    const syncPaused = async () => {
      let hidden = document.visibilityState === 'hidden';
      try {
        const win = getCurrentWindow();
        hidden = hidden || !(await win.isVisible()) || (await win.isMinimized());
      } catch {
        // Поза Tauri (браузер) — спираємось лише на visibilityState.
      }
      if (hidden === uiPaused) return;
      uiPaused = hidden;
      document.documentElement.classList.toggle('paused', hidden);
      if (!hidden) window.dispatchEvent(new Event('ui-resume'));
    };
    const pausedTimer = window.setInterval(() => void syncPaused(), 1500);
    document.addEventListener('visibilitychange', syncPaused);
    window.addEventListener('focus', syncPaused);
    window.addEventListener('resize', syncPaused);
    void syncPaused();

    let parallaxRaf = 0;
    const parallaxHandler = (event: PointerEvent) => {
      if (!animOn) return;
      cancelAnimationFrame(parallaxRaf);
      parallaxRaf = requestAnimationFrame(() => {
        const root = document.documentElement;
        root.style.setProperty('--px', String((event.clientX / window.innerWidth - 0.5) * 2));
        root.style.setProperty('--py', String((event.clientY / window.innerHeight - 0.5) * 2));
      });
    };
    window.addEventListener('pointermove', parallaxHandler);

    let lastHoverAt = 0;
    const hoverSelector = 'button, a, [role="button"]';
    const hoverHandler = (event: PointerEvent) => {
      if (!snapshot?.settings.play_hover_sound || event.pointerType === 'touch') return;
      const el = (event.target as Element | null)?.closest?.(hoverSelector);
      if (!el || (el as HTMLButtonElement).disabled) return;
      const from = (event.relatedTarget as Element | null)?.closest?.(hoverSelector);
      if (from === el) return;
      const t = performance.now();
      if (t - lastHoverAt < 90) return;
      lastHoverAt = t;
      void play('hover', true);
    };
    document.addEventListener('pointerover', hoverHandler);

    const viewingTimer = window.setInterval(() => {
      if (viewingStreamId === null) return;
      const stream = streams.find((item) => item.id === viewingStreamId);
      if (!stream) {
        viewingStreamId = null;
        return;
      }
      const start = parseLocal(stream.starts_at);
      const explicitEnd = stream.ends_at ? parseLocal(stream.ends_at) : Number.NaN;
      const milestoneMinutes = stream.rewards.reduce(
        (max, reward) => Math.max(max, reward.watch_minutes || 0),
        0,
      );
      const durationMinutes = Math.max(stream.watch_minutes || 0, milestoneMinutes);
      const finish = Number.isFinite(explicitEnd)
        ? explicitEnd
        : start + durationMinutes * 60_000;
      const nowMs = Date.now();

      if (!Number.isFinite(start) || !Number.isFinite(finish) || nowMs < start) {
        if (nowMs < start) void startViewingSession(stream.id);
        return;
      }

      if (nowMs >= finish) {
        void stopViewingSession(stream.id).then(async (added) => {
          if (!stream.watched) {
            const watchedMinutes = (stream.watched_minutes ?? 0) + added;
            await setWatched(stream.id, true, 'auto', watchedMinutes);
            await reload();
            void processSchedule();
          }
          viewingStreamId = null;
        });
        return;
      }

      void tickViewingSession(stream.id).then((added) => {
        if (added > 0) void reload();
      });
    }, 15_000);

    const beforeUnloadHandler = () => {
      if (viewingStreamId !== null) void stopViewingSession(viewingStreamId);
    };
    window.addEventListener('beforeunload', beforeUnloadHandler);

    void reload().then(async () => {
      await recoverViewingSessions((snapshot?.streams ?? []).map((stream) => stream.id));
      await processSchedule();
    });

    // Тиха перевірка оновлень при старті — у треї важливо не сидіти на старій версії.
    void api.checkUpdate().then((info) => {
      if (info) pushToast(`${t('Доступне оновлення')} ${info.version}`, 'warn');
    }).catch(() => {});

    return () => {
      document.removeEventListener('visibilitychange', wakeHandler);
      window.removeEventListener('focus', wakeHandler);
      window.clearInterval(pausedTimer);
      document.removeEventListener('visibilitychange', syncPaused);
      window.removeEventListener('focus', syncPaused);
      window.removeEventListener('resize', syncPaused);
      document.documentElement.classList.remove('paused');
      window.removeEventListener('beforeunload', beforeUnloadHandler);
      document.removeEventListener('pointerover', hoverHandler);
      window.removeEventListener('pointermove', parallaxHandler);
      cancelAnimationFrame(parallaxRaf);
      window.clearInterval(clockTimer);
      window.clearInterval(scheduleTimer);
      window.clearInterval(tokenTimer);
      window.clearInterval(streamTimer);
      window.clearInterval(rewardTimer);
      window.clearInterval(viewingTimer);
      pulseTimers.forEach((timer) => window.clearTimeout(timer));
      pulseTimers = [];
      window.clearTimeout(tokenRippleTimer);
      particleHost?.replaceChildren();
      unlisten?.();
    };
  });
</script>

<div class="bg-layer" aria-hidden="true"><div class="bg-img"></div></div>
<div class="grain" aria-hidden="true"></div>
<div class="fx-particles" id="particles" aria-hidden="true"></div>

<svg class="bar-defs" width="0" height="0" aria-hidden="true">
  <defs>
    <radialGradient id="craterGrad" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#050505" />
      <stop offset="65%" stop-color="#1a1a1a" />
      <stop offset="85%" stop-color="#4a4a4a" />
      <stop offset="100%" stop-color="#7a7a7a" />
    </radialGradient>
    <g id="holeShape">
      <g stroke="#999" stroke-width="2.5" fill="none" stroke-linecap="round" opacity=".8">
        <path d="M100 100 L65 55 L50 45 L35 48" />
        <path d="M100 100 L145 60 L165 55 L175 40" />
        <path d="M100 100 L150 120 L170 135 L180 130" />
        <path d="M100 100 L115 155 L125 175 L118 188" />
        <path d="M100 100 L55 140 L35 150 L25 165" />
        <path d="M100 100 L45 95 L25 90" />
      </g>
      <polygon points="100,52 122,58 142,72 150,95 144,122 128,142 102,148 76,142 58,125 52,98 62,72 80,58" fill="#5c5c5c" opacity=".85" />
      <circle cx="100" cy="100" r="46" fill="none" stroke="#e8b84b" stroke-opacity=".5" stroke-width="2" />
      <g fill="#3a3a3a" stroke="#1f1f1f" stroke-width="2">
        <polygon points="88,65 100,45 112,65" />
        <polygon points="122,72 145,62 132,88" />
        <polygon points="135,102 155,112 132,122" />
        <polygon points="115,132 118,155 98,136" />
        <polygon points="82,132 65,148 72,118" />
        <polygon points="65,98 45,92 68,82" />
      </g>
      <polygon points="100,66 116,70 130,82 134,100 128,118 114,130 98,133 80,126 68,112 66,94 74,76 86,68" fill="url(#craterGrad)" stroke="#000" stroke-width="3" />
    </g>
    <path
      id="tankShape"
      d="M2952 3327 c-20 -31 -29 -35 -345 -124 l-324 -93 -839 10 c-461 5 -962 10 -1111 10 l-273 0 0 -35 0 -35 123 -1 c310 -1 2083 -45 2094 -52 6 -4 28 -36 48 -72 32 -57 44 -69 98 -98 l62 -32 -106 -3 -106 -3 -64 -67 -64 -66 -412 -36 c-489 -43 -469 -37 -516 -162 -28 -77 -34 -118 -17 -118 5 0 58 -44 117 -98 216 -195 464 -388 591 -459 l63 -36 1162 5 c1305 6 1187 -2 1314 82 84 55 274 228 387 351 l91 100 34 153 35 153 33 -6 c40 -7 43 7 13 65 -75 146 -133 160 -706 160 l-391 0 -7 111 c-8 124 -36 246 -65 288 -43 59 -199 94 -406 90 -99 -2 -100 -1 -115 25 l-15 26 -182 0 -181 0 -20 -33z"
    />
    <g id="tankMark" transform="translate(0,512) scale(0.1,-0.1)" fill="currentColor" stroke="none">
      <use href="#tankShape" />
    </g>
    <g id="crosshairShape" fill="#22d3ee">
      <circle cx="50" cy="50" r="30" fill="none" stroke="#22d3ee" stroke-width="8" />
      <rect x="46" y="5" width="8" height="23" rx="4" />
      <rect x="46" y="72" width="8" height="23" rx="4" />
      <rect x="5" y="46" width="23" height="8" rx="4" />
      <rect x="72" y="46" width="23" height="8" rx="4" />
      <circle cx="50" cy="50" r="5" />
    </g>
  </defs>
</svg>

<div class="bars top titlebar" data-tauri-drag-region>
  <span class="tb-title" data-tauri-drag-region>WOT STREAM TRACKER</span>
  <div class="tb-btns">
    <button type="button" aria-label={t('Свернуть')} onclick={() => void getCurrentWindow().minimize()}>
      <svg width="12" height="12" viewBox="0 0 12 12"><path d="M2 6h8" stroke="currentColor" stroke-width="1.2" fill="none" /></svg>
    </button>
    <button type="button" aria-label={t('Развернуть')} onclick={() => void getCurrentWindow().toggleMaximize()}>
      <svg width="12" height="12" viewBox="0 0 12 12"><rect x="2.5" y="2.5" width="7" height="7" rx="1" stroke="currentColor" stroke-width="1.2" fill="none" /></svg>
    </button>
    <button type="button" class="x" aria-label={t('Закрыть')} onclick={() => void getCurrentWindow().close()}>
      <svg width="12" height="12" viewBox="0 0 12 12"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" stroke-width="1.2" fill="none" /></svg>
    </button>
  </div>
</div>

{#if !snapshot && loading}
  <div class="loading-screen">
    <div>
      <div class="spinner"></div>
      <div>{t('Завантаження бази даних…')}</div>
    </div>
  </div>
{:else if !snapshot}
  <div class="loading-screen">
    <div>
      <div class="badge gold" style="margin-bottom: 12px"><Icon name="warning" size={13} /> {t('Помилка')}</div>
      <div style="margin-bottom: 14px">{error || t('Не вдалося завантажити дані.')}</div>
      <button class="btn primary" type="button" onclick={() => void reload()}>
        <Icon name="refresh" size={15} /> {t('Повторити')}
      </button>
    </div>
  </div>
{:else}
  <div class="bars bottom"></div>

  <div class="shell" class:fixed={view !== 'home'}>
    <header>
      <button class="brand brand-btn" type="button" use:tooltip={t('На головну')} onclick={() => go('home')}>
        <div class="mark"><img class="brand-tank" src="/tank.svg" alt="" /></div>
        <div>
          <b>WOT Stream Tracker</b>
          <span>{t('Розклад стримів з Twitch Drops для World of Tanks')}</span>
        </div>
      </button>
      <div class="lang-switch" role="group" aria-label={t('Мова')}>
        {#each ['ua', 'en'] as lang (lang)}
          <span class="lang-item">
            <button
              class="lang-tank"
              class:active={(settings.language ?? 'ua') === lang}
              class:hit={langHit === lang}
              type="button"
              aria-label={lang === 'ua' ? t('Українська') : 'English'}
              aria-pressed={(settings.language ?? 'ua') === lang}
              onclick={() => void setLanguage(lang as Lang)}
            >
              <svg class="tank" viewBox="0 0 512 512" aria-hidden="true"><use href="#tankMark" /></svg>
              <svg class="hole" viewBox="0 0 200 200" aria-hidden="true"><use href="#holeShape" /></svg>
            </button>
            <small class:on={(settings.language ?? 'ua') === lang}>{lang.toUpperCase()}</small>
          </span>
        {/each}
      </div>
      <div class="score" use:tooltip={rotatingToken?.name ?? ''}>
        {#if rotatingToken}
          <div class="side">
            <img src={rotatingToken.icon} alt="" />
            <span>{rotatingToken.name}</span>
          </div>
          <div class="num" class:bump={tokenRipple}>
            {#if tokenRipple}<span class="ripple" aria-hidden="true"></span>{/if}
            {#each tokenPulses as pulse (pulse.id)}
              <span class="fly" class:neg={pulse.delta < 0}>{pulse.delta > 0 ? `+${pulse.delta}` : pulse.delta}</span>
            {/each}
            {#key tokenBump}
              <span class="glow-num" class:bump={tokenBump > 0}>{rotatingTotal?.collected ?? 0}</span>
            {/key}
            <span class="den">/ {rotatingTotal?.planned ?? 0}</span>
          </div>
        {/if}
      </div>
    </header>

    {#if view === 'home'}
    <section class="stage" class:air={heroIsLive}>
      {#if heroIsLive}
        <div class="stage-glow"></div>
        <div class="rec"><i></i>REC <span>{recCode}</span></div>
      {/if}
      {#if heroIsLive && heroSourceLabel}
        <div class="opened-source" use:tooltip={heroSource ?? ''}>
          {t('Відкрито')} <b>{heroSourceLabel}</b>
        </div>
      {/if}
      <div>
        <div class="kicker">
          {heroLabel}
          {#if heroStream && isFullyClaimed(heroStream)}
            <span class="live">{t('Переглянуто')}</span>
          {:else if heroIsLive}
            <span class="live on-air">{t('В ефірі')}</span>
          {:else if heroStream}
            <span class="live">{t('Очікування')}</span>
          {/if}
        </div>
        <h1 class="display" data-text={heroDateText}>
          {heroDateText}
          {#if heroStream?.ends_at}
            <span class="stream-hours">{streamHours(heroStream)} {t('год')}</span>
          {/if}
        </h1>
        {#if heroStream}
          <div class="start-time">{formatTime(heroStream.starts_at)}</div>
          <MilestoneBar
            stream={heroStream}
            watched={effectiveMinutes(heroStream, now)}
            {tokenSrc}
            live={heroIsLive}
          />
          {#if heroIsLive}
            <button class="cta" type="button" onclick={() => void openStream(heroStream!)}>
              <span>{t('Відкрити стрім →')}</span>
            </button>
          {/if}
        {:else}
          <div class="meta" style="margin-top: 16px">{t('Додайте перший стрим, щоб увімкнути нагадування.')}</div>
          <button class="cta" type="button" onclick={openNewStream}>
            <span>{t('Додати стрим →')}</span>
          </button>
        {/if}
      </div>
      <div class="clock">
        {#if !heroIsLive}
          <div class="digits">{heroCountdown}</div>
          <small>{heroCountdownCaption}</small>
          <div class="line"></div>
        {/if}
      {#if heroIsLive && liveTarget}
        <div class="ring" use:tooltip={`${t('До нагороди')}: ${formatCountdown(Math.max(0, (liveTarget - liveElapsedMin) * 60_000))}`}>
          <div class="ring-box" class:burst>
            <svg viewBox="0 0 160 160" aria-hidden="true">
              <defs>
                <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stop-color="#ffd76a" />
                  <stop offset="1" stop-color="#ff8a3d" />
                </linearGradient>
              </defs>
              {#each TICKS as tick (tick.i)}
                <line
                  class="ring-tick"
                  class:major={tick.major}
                  class:lit={tick.i / 60 < liveProgress}
                  x1={tick.x1}
                  y1={tick.y1}
                  x2={tick.x2}
                  y2={tick.y2}
                />
              {/each}
              <circle class="ring-track" cx="80" cy="80" r={RING_R} />
              <g transform="rotate(-90 80 80)">
                <circle
                  class="ring-bar"
                  cx="80"
                  cy="80"
                  r={RING_R}
                  stroke="url(#ringGrad)"
                  stroke-dasharray={RING_LEN}
                  stroke-dashoffset={RING_LEN * (1 - liveProgress)}
                />
              </g>
              <g class="ring-head" style={`transform: rotate(${liveProgress * 360}deg)`}>
                <circle cx="80" cy="14" r="5" />
              </g>
            </svg>
            <div class="ring-text">
              {#if ringDone}
                <span class="ring-num">✓</span>
                <span class="ring-unit">{liveTarget} {t('хв')} · {t('готово')}</span>
              {:else}
                <span class="ring-num">{clockHMS((liveTarget - liveElapsedMin) * 60)}</span>
                <span class="ring-unit">{t('до')} {liveTarget} {t('хв')}</span>
              {/if}
            </div>
          </div>
        </div>
      {/if}
      </div>
    </section>

    <div class="lower">
      <div>
        <div class="title">
          <span class="name">{t('Далі в черзі')}</span>
        </div>
        <div class="upcoming" bind:clientWidth={upcomingWidth} style={`--view-w:${upcomingWidth}px`}>
          {#if upcomingCount}
            <div
              class="upcoming-track"
              class:no-transition={upcomingNoTransition}
              style={`transform: translateX(-${upcomingStep * upcomingStepPx}px)`}
            >
              {#each upcomingTrack as stream, index (index)}
                <div class="up" style={`--i:${index % 6}`}>
                  <span class="up-index" aria-hidden="true"><span>{String((index % upcomingCount) + 1).padStart(2, '0')}</span></span>
                  <div class="up-top">
                    <span class="up-date">
                      {formatDate(stream.starts_at)}
                      {#if stream.ends_at}<span class="stream-hours">{streamHours(stream)} {t('год')}</span>{/if}
                    </span>
                    <span class="up-start">{formatTime(stream.starts_at)}</span>
                  </div>
                  {#if tokenMilestones(stream).length || rewardMilestones(stream).length}
                    <div class="badges">
                      {#each tokenMilestones(stream) as milestone, i (milestone.id)}
                        <span class={`badge ${i === 0 ? 'badge-time' : 'badge-mile-time'}`}>{milestone.watch_minutes} {t('ХВ')}</span>
                        <span class="badge badge-token">
                          <img src={tokenSrc(milestone.token_type_id ?? 0)} alt="" />
                          {milestone.amount}
                        </span>
                      {/each}
                      {#if rewardMilestones(stream).length}
                        <span class="badge badge-extra">{extraRewardsMinutes(stream)} {t('ХВ')} · {extraRewardsSummary(stream)}</span>
                      {/if}
                    </div>
                  {/if}
                </div>
              {/each}
            </div>
          {:else}
            <div class="empty">{t('Більше майбутніх стримів у розкладі немає.')}</div>
          {/if}
        </div>
        <div class="upcoming-footer">
          <button class="add" type="button" onclick={openNewStream}>{t('+ Додати стрим')}</button>
          {#if upcomingCount > 1}
            <div class="upcoming-nav">
              <button type="button" onclick={() => advanceUpcoming(1)}>{t('← Далі')}</button>
              <b>
                {String((upcomingStep % upcomingCount) + 1).padStart(2, '0')} / {String(upcomingCount).padStart(2, '0')}
              </b>
              <button type="button" onclick={() => advanceUpcoming(-1)}>{t('Назад →')}</button>
            </div>
          {/if}
        </div>
      </div>

      <div
        class="film-zone"
        role="region"
        aria-label={t('Карусель нагород')}
        onpointerenter={() => (rewardPaused = true)}
        onpointerleave={() => (rewardPaused = false)}
      >
        <div class="film-title">{t('Нагороди')}</div>
        <div class="film" bind:clientWidth={filmWidth} style={`--view-w:${filmWidth}px`}>
          {#if rewardCount}
            <div
              class="film-track"
              class:no-transition={rewardNoTransition}
              style={`transform: translateX(-${rewardStep * rewardStepPx}px)`}
            >
              {#each rewardTrack as reward, index (index)}
                <div class="shot" class:unlocked={reward.unlocked} style={`--i:${index % 6}`} use:tilt use:rewardFlash={{ id: reward.id, unlocked: reward.unlocked }}>
                  <div class="sh-head">
                    <img src={reward.token_icon} alt="" />
                    <span>{reward.name}</span>
                  </div>
                  <div class="sh-img" style={`background-image: url("${reward.icon}")`}></div>
                  <div class="sh-foot">{reward.collected} / {reward.cost}</div>
                  <div class="sh-bar">
                    <i
                      style={`width:${Math.min(100, Math.round((Number(reward.collected) / reward.cost) * 100))}%`}
                    ></i>
                  </div>
                  {#if !reward.unlocked}
                    {@const missing = Math.max(0, reward.cost - Number(reward.collected))}
                    <div class="lock-hint">
                      <i><Icon name="lock" size={18} /></i>
                      <span>{t('Не вистачає')} {missing} {pluralTokens(missing)}</span>
                    </div>
                  {/if}
                </div>
              {/each}
            </div>
          {:else}
            <div class="empty">{t('Нагород не додано.')}</div>
          {/if}
        </div>
        <div class="film-nav">
          <button
            type="button"
            disabled={rewardCount < 2}
            onclick={() => advanceRewards(1)}
          >{t('← Далі')}</button>
          <b>
            {String(rewardCount ? (rewardStep % rewardCount) + 1 : 0).padStart(2, '0')} / {String(rewardCount).padStart(2, '0')}
          </b>
          <button
            type="button"
            disabled={rewardCount < 2}
            onclick={() => advanceRewards(-1)}
          >{t('Назад →')}</button>
        </div>
      </div>
    </div>

    {:else}
      {#key view}
        <div class="view" in:fly|global={{ y: 14, duration: 220 }}>
          {#if view === 'schedule'}
            <ScheduleView
              streams={snapshot.streams}
              tokenTypes={snapshot.tokenTypes}
              hidePast={settings.hide_past_streams}
              milestoneEvents={snapshot.milestoneEvents}
              {now}
              onedit={editStream}
              onadd={openNewStream}
              onchanged={async () => {
                await reload();
                void processSchedule();
              }}
              onmessage={pushToast}
            />
          {:else if view === 'rewards'}
            <RewardsView rewards={snapshot.rewards} types={snapshot.tokenTypes} onchanged={() => reload()} />
          {:else if view === 'settings'}
            <SettingsView {snapshot} onchanged={() => reload()} />
          {/if}
        </div>
      {/key}
    {/if}

    <nav class="dock">
      {#each NAV as item (item.id)}
        <button class:on={view === item.id} type="button" onclick={() => go(item.id)}>{item.label}</button>
      {/each}
      <span class="sep"></span>
      <button type="button" onclick={() => void openLink(settings.drops_url)}>{t('Забрати Drops')}</button>
      <button type="button" onclick={() => (showThanks = true)}>{t('Подяка')}</button>
    </nav>
  </div>

  {#if showStreamForm}
    <StreamForm
      stream={editingStream}
      tokenTypes={snapshot.tokenTypes}
      onsave={saveStreamFromForm}
      oncancel={() => (showStreamForm = false)}
    />
  {/if}

  {#if showThanks}
    <ThanksView
      onclose={() => (showThanks = false)}
      onrecruit={() => {
        showThanks = false;
        void openLink(settings.referral_url);
      }}
    />
  {/if}

  <Achievement item={achievement} animate={animOn} />

  <div class="toast-stack">
    {#each toasts as toast (toast.id)}
      <div class="toast {toast.kind}">
        <Icon name={toast.kind === 'success' ? 'check' : 'warning'} size={15} />
        <span>{toast.text}</span>
      </div>
    {/each}
  </div>
{/if}
