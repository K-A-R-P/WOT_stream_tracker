import type { MilestoneEvent, StreamRow } from './types';

/**
 * Стрим «повністю забраний»: усі пороги часу (основний + додаткові нагороди) пройдені.
 * Поріг вважається пройденим, якщо по ньому було сповіщення (подія) або збережених хвилин достатньо.
 */
export function isStreamClaimed(
  stream: StreamRow,
  milestoneEvents: MilestoneEvent[],
  mainEvents: number[],
): boolean {
  if (!stream.watched) return false;
  const minutes = stream.watched_minutes ?? 0;
  let hasThresholds = false;

  const main = stream.watch_minutes || 0;
  if (main > 0) {
    hasThresholds = true;
    if (!(mainEvents.includes(stream.id) || minutes >= main)) return false;
  }

  for (const reward of stream.rewards ?? []) {
    if ((reward.watch_minutes || 0) <= 0) continue;
    hasThresholds = true;
    const notified = milestoneEvents.some(
      (event) => event.stream_id === stream.id && event.milestone_id === reward.id,
    );
    if (!(notified || minutes >= reward.watch_minutes)) return false;
  }

  return hasThresholds ? true : stream.watched;
}
