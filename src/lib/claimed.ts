import type { MilestoneEvent, StreamRow } from './types';

/**
 * Стрим «повністю забраний»: усі віхи (жетони й нагороди) пройдені.
 * Віха вважається пройденою, якщо по ній було сповіщення (подія) або збережених хвилин достатньо.
 */
export function isStreamClaimed(stream: StreamRow, milestoneEvents: MilestoneEvent[]): boolean {
  if (!stream.watched) return false;
  const minutes = stream.watched_minutes ?? 0;
  let hasMilestones = false;

  for (const reward of stream.rewards ?? []) {
    if ((reward.watch_minutes || 0) <= 0) continue;
    hasMilestones = true;
    const notified = milestoneEvents.some(
      (event) => event.stream_id === stream.id && event.milestone_id === reward.id,
    );
    if (!(notified || minutes >= reward.watch_minutes)) return false;
  }

  return hasMilestones ? true : stream.watched;
}
