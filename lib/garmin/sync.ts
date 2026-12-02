import { PLAN_START } from "../athlete";
import { addDays, dubaiToday } from "../dates";
import type { DB } from "../db";
import {
  createActivity,
  listActivities,
  listPlan,
  mergeDaily,
  updateActivity,
  updatePlanDay,
} from "../repo";
import type { Activity, ActivityKind } from "../types";
import { GARMIN_HISTORY_START } from "./slice";
import { kindFromTypeKey, paceFromSpeed, type GarminClient, type GarminPull, type SyncResult } from "./types";
import { judgePlanStatus } from "./match";

const HISTORY_START = GARMIN_HISTORY_START;

export function syncWindow(today: string, lastSuccessAt: string | null): { since: string; wellnessDates: string[] } {
  const since = lastSuccessAt ? addDays(today, -3) : HISTORY_START;
  const wellnessStart = since < HISTORY_START ? HISTORY_START : since;
  const dates: string[] = [];
  for (let cursor = wellnessStart; cursor <= today; cursor = addDays(cursor, 1)) dates.push(cursor);
  return { since: since < PLAN_START ? HISTORY_START : since, wellnessDates: dates };
}

function sheetMatch(rows: Activity[], kind: ActivityKind, distanceKm: number | null): Activity | null {
  const open = rows.filter(
    (row) =>
      row.kind === kind &&
      (row.externalKey?.startsWith("sheet:") || row.source === "import") &&
      !row.externalKey?.startsWith("garmin:"),
  );
  if (!open.length) return null;
  if (open.length === 1 || distanceKm == null) return open[0];
  return open.sort(
    (a, b) => Math.abs((a.distanceKm ?? distanceKm) - distanceKm) - Math.abs((b.distanceKm ?? distanceKm) - distanceKm),
  )[0];
}

export async function applyGarminPull(db: DB, pull: GarminPull): Promise<SyncResult> {
  const result: SyncResult = { activities: 0, matchedSheet: 0, wellness: 0, markedDone: 0, markedPartial: 0 };
  const touched = new Set<string>();

  for (const activity of pull.activities) {
    const kind = kindFromTypeKey(activity.typeKey);
    const distanceKm = activity.distanceM == null ? null : Math.round((activity.distanceM / 1000) * 100) / 100;
    const durationMin = activity.durationSec == null ? null : Math.round((activity.durationSec / 60) * 10) / 10;
    const input = {
      date: activity.date,
      kind,
      name: activity.name || kind,
      durationMin,
      distanceKm,
      paceSecPerKm: paceFromSpeed(activity.speedMps, kind),
      avgHr: activity.avgHr,
      maxHr: activity.maxHr,
      trainingEffectAerobic: activity.aerobicTe,
      trainingEffectAnaerobic: activity.anaerobicTe,
      trainingLoad: activity.trainingLoad,
      calories: activity.calories,
      source: "garmin",
      externalKey: `garmin:${activity.id}`,
    };
    const existingKey = (await listActivities(db, activity.date, activity.date)).find((row) => row.externalKey === input.externalKey);
    if (existingKey) {
      await updateActivity(db, existingKey.id, input);
    } else {
      const sameDay = await listActivities(db, activity.date, activity.date);
      const sheet = sheetMatch(sameDay, kind, distanceKm);
      if (sheet) {
        await updateActivity(db, sheet.id, input);
        result.matchedSheet += 1;
      } else {
        await createActivity(db, input);
      }
    }
    result.activities += 1;
    touched.add(activity.date);
  }

  for (const day of pull.wellness) {
    const patch: Parameters<typeof mergeDaily>[2] = {};
    if (day.sleepHours != null) patch.sleepHours = day.sleepHours;
    if (day.sleepScore != null) patch.sleepScore = day.sleepScore;
    if (day.hrv != null) patch.hrv = day.hrv;
    if (day.readiness != null) patch.readiness = day.readiness;
    if (day.restingHr != null) patch.restingHr = day.restingHr;
    if (day.weightKg != null) patch.weightKg = day.weightKg;
    if (day.bodyFatPct != null) patch.bodyFatPct = day.bodyFatPct;
    if (Object.keys(patch).length) await mergeDaily(db, day.date, patch);
    result.wellness += 1;
    touched.add(day.date);
  }

  const plan = await listPlan(db);
  for (const date of touched) {
    const planned = plan.find((day) => day.date === date);
    if (!planned) continue;
    const verdict = judgePlanStatus(planned, await listActivities(db, date, date));
    if (verdict === "done") {
      await updatePlanDay(db, date, { status: "done" });
      result.markedDone += 1;
    } else if (verdict === "partial") {
      await updatePlanDay(db, date, { status: "partial" });
      result.markedPartial += 1;
    }
  }
  return result;
}

export async function readSyncStatus(db: DB) {
  const row = await db.prepare("SELECT * FROM sync_status WHERE id = 1").get() as
    | {
        last_attempt_at: string | null;
        last_success_at: string | null;
        last_error: string | null;
        summary: string | null;
        running: number;
      }
    | undefined;
  const token = (await db.prepare("SELECT id FROM garmin_tokens WHERE id = 1").get()) as { id: number } | undefined;
  const cursor = (await db.prepare("SELECT value FROM meta WHERE key = 'garmin-cursor'").get()) as { value: string } | undefined;
  const today = dubaiToday();
  const yesterday = addDays(today, -1);
  const refreshFrom = yesterday < GARMIN_HISTORY_START ? GARMIN_HISTORY_START : yesterday;
  const syncedThrough = cursor?.value ?? null;
  return {
    configured: Boolean(token) || Boolean(process.env.GARMIN_EMAIL && process.env.GARMIN_PASSWORD),
    lastAttemptAt: row?.last_attempt_at ?? null,
    lastSuccessAt: row?.last_success_at ?? null,
    lastError: row?.last_error ?? null,
    summary: row?.summary ?? null,
    running: Boolean(row?.running),
    caughtUp: Boolean(syncedThrough && syncedThrough >= refreshFrom),
    syncedThrough,
    today,
  };
}

export async function writeSyncStatus(
  db: DB,
  patch: { attempt?: boolean; success?: boolean; error?: string | null; summary?: string | null; running?: boolean },
) {
  const current = await readSyncStatus(db);
  const now = new Date().toISOString();
  await db.prepare(`
    INSERT INTO sync_status (id, last_attempt_at, last_success_at, last_error, summary, running)
    VALUES (1, @lastAttemptAt, @lastSuccessAt, @lastError, @summary, @running)
    ON CONFLICT(id) DO UPDATE SET
      last_attempt_at = excluded.last_attempt_at,
      last_success_at = excluded.last_success_at,
      last_error = excluded.last_error,
      summary = excluded.summary,
      running = excluded.running
  `).run({
    lastAttemptAt: patch.attempt ? now : current.lastAttemptAt,
    lastSuccessAt: patch.success ? now : current.lastSuccessAt,
    lastError: patch.error === undefined ? current.lastError : patch.error,
    summary: patch.summary === undefined ? current.summary : patch.summary,
    running: patch.running ? 1 : 0,
  });
}

export async function markGarminCursor(db: DB, day: string) {
  await db.prepare(
    `INSERT INTO meta (key, value) VALUES ('garmin-cursor', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(day);
}

export async function runGarminSync(db: DB, client: GarminClient, today = dubaiToday()): Promise<SyncResult> {
  const status = await readSyncStatus(db);
  const window = syncWindow(today, status.lastSuccessAt);
  const pull = await client.pull(window.since, window.wellnessDates);
  return await applyGarminPull(db, pull);
}
