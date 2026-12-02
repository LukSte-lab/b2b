import { addDays, daysBetween } from "../dates";

export const GARMIN_HISTORY_START = "2026-11-22";

/**
 * One Worker invocation stays small enough for the free plan (50 subrequests
 * and 50 D1 queries). While the cursor is behind yesterday, that is a single
 * day. The phone then calls again. Once yesterday is in reach, one call
 * refreshes yesterday and today.
 */
export function workerSyncSlice(today: string, cursor: string | null): {
  since: string;
  dates: string[];
  nextCursor: string;
  caughtUp: boolean;
} {
  const yesterday = addDays(today, -1);
  const refreshFrom = yesterday < GARMIN_HISTORY_START ? GARMIN_HISTORY_START : yesterday;
  const next = !cursor || cursor < GARMIN_HISTORY_START ? GARMIN_HISTORY_START : addDays(cursor, 1);
  if (next >= refreshFrom) {
    const dates: string[] = [];
    for (let day = refreshFrom; day <= today; day = addDays(day, 1)) dates.push(day);
    return { since: refreshFrom, dates, nextCursor: today, caughtUp: true };
  }
  return { since: next, dates: [next], nextCursor: next, caughtUp: false };
}

export function syncCatchup(today: string, syncedThrough: string | null): { done: number; total: number } {
  const total = daysBetween(GARMIN_HISTORY_START, today) + 1;
  if (!syncedThrough || syncedThrough < GARMIN_HISTORY_START) return { done: 0, total };
  const done = Math.min(total, daysBetween(GARMIN_HISTORY_START, syncedThrough) + 1);
  return { done, total };
}
