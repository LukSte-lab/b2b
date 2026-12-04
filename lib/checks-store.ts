import { dubaiToday } from "./dates";
import type { DB } from "./db";
import { listActivities, listPlan, updatePlanDay } from "./repo";
import { checkGarmin, checkLyfta, plannedParts, type CheckDraft, type LyftaWorkout, type Verdict } from "./plan-check";
import type { Activity, StoredCheck } from "./types";

export type { StoredCheck };

type Row = {
  date: string;
  source: "garmin" | "lyfta";
  verdict: Verdict;
  reason: string;
  suggestion: string | null;
  suggestion_kind: string | null;
  suggestion_target: string | null;
  suggestion_state: string | null;
  updated_at: string;
};

export async function listChecks(db: DB): Promise<StoredCheck[]> {
  const rows = (await db.prepare("SELECT * FROM plan_checks ORDER BY date, source").all()) as Row[];
  return rows.map((r) => ({
    date: r.date,
    source: r.source,
    verdict: r.verdict,
    reason: r.reason,
    suggestion: r.suggestion,
    suggestionKind: r.suggestion_kind,
    suggestionTarget: r.suggestion_target,
    suggestionState: r.suggestion_state,
    updatedAt: r.updated_at,
  }));
}

async function saveCheck(db: DB, draft: CheckDraft) {
  await db
    .prepare(
      `INSERT INTO plan_checks (date, source, verdict, reason, suggestion, suggestion_kind, suggestion_target, suggestion_state, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(date, source) DO UPDATE SET
         verdict = excluded.verdict,
         reason = excluded.reason,
         suggestion = CASE WHEN plan_checks.suggestion_state IN ('accepted', 'dismissed') THEN plan_checks.suggestion ELSE excluded.suggestion END,
         suggestion_kind = CASE WHEN plan_checks.suggestion_state IN ('accepted', 'dismissed') THEN plan_checks.suggestion_kind ELSE excluded.suggestion_kind END,
         suggestion_target = CASE WHEN plan_checks.suggestion_state IN ('accepted', 'dismissed') THEN plan_checks.suggestion_target ELSE excluded.suggestion_target END,
         suggestion_state = CASE WHEN plan_checks.suggestion_state IN ('accepted', 'dismissed') THEN plan_checks.suggestion_state ELSE CASE WHEN excluded.suggestion IS NULL THEN NULL ELSE 'open' END END,
         updated_at = excluded.updated_at`,
    )
    .run(
      draft.date,
      draft.source,
      draft.verdict,
      draft.reason,
      draft.suggestion?.text ?? null,
      draft.suggestion?.kind ?? null,
      draft.suggestion?.target ?? null,
      draft.suggestion ? "open" : null,
      new Date().toISOString(),
    );
}

async function clearCheck(db: DB, date: string, source: string) {
  await db.prepare("DELETE FROM plan_checks WHERE date = ? AND source = ? AND (suggestion_state IS NULL OR suggestion_state = 'open')").run(date, source);
}

export async function listLyftaWorkouts(db: DB): Promise<LyftaWorkout[]> {
  const rows = (await db.prepare("SELECT * FROM lyfta_workouts ORDER BY date").all()) as {
    id: string;
    date: string;
    title: string;
    exercises_json: string;
    volume: number | null;
    sets: number | null;
  }[];
  return rows.map((r) => ({
    id: r.id,
    date: r.date,
    title: r.title,
    exercises: JSON.parse(r.exercises_json) as LyftaWorkout["exercises"],
    volume: r.volume,
    sets: r.sets ?? 0,
  }));
}

function group<T extends { date: string }>(rows: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) map.set(row.date, [...(map.get(row.date) ?? []), row]);
  return map;
}

export type ReconcileResult = { checked: number; statusChanges: number };

/**
 * Compare synced data with the plan for every plan day from 30 Nov up to today.
 * Garmin decides runs and rides; Lyfta decides gym. A day with both parts is done only when both are.
 * Never rewrites future plan days.
 */
export async function reconcilePlan(db: DB, today = dubaiToday()): Promise<ReconcileResult> {
  const plan = await listPlan(db);
  const acts = group<Activity>(await listActivities(db));
  const lyfta = group<LyftaWorkout>(await listLyftaWorkouts(db));
  const result: ReconcileResult = { checked: 0, statusChanges: 0 };

  for (const day of plan) {
    if (day.date > today || day.date < "2026-11-30") continue;
    const parts = plannedParts(day);
    const g = checkGarmin(day, acts, plan, today);
    const l = checkLyfta(day, lyfta, plan, today);
    if (g) await saveCheck(db, g);
    else await clearCheck(db, day.date, "garmin");
    if (l) await saveCheck(db, l);
    else await clearCheck(db, day.date, "lyfta");
    if (g || l) result.checked += 1;

    // Combined status. Only move planned/partial/done forward automatically; never override skipped.
    if (day.status === "skipped") continue;
    let next: string | null = null;
    const real = (v: Verdict | null | undefined) => (v && v !== "missed" ? v : null);
    const gv = real(g?.verdict);
    const lv = real(l?.verdict);
    const both = parts.includes("cardio") && parts.includes("gym");
    if (both) {
      if (gv === "done" && lv === "done") next = "done";
      else if (gv === "swapped" || lv === "swapped") next = gv === "done" || lv === "done" ? "partial" : "swapped";
      else if (gv || lv) next = "partial";
    } else if (parts.includes("cardio")) {
      next = gv === "done" ? "done" : gv === "partial" ? "partial" : gv === "swapped" ? "swapped" : null;
    } else if (parts.includes("gym")) {
      next = lv === "done" ? "done" : lv === "swapped" ? "swapped" : null;
    }
    if (!next || next === day.status) continue;
    // Don't downgrade a day the user marked done, and don't touch a swapped day unless the check agrees.
    if (day.status === "done") continue;
    if (day.status === "swapped") continue;
    // Today is not over: only mark done/partial from data, never missed.
    await updatePlanDay(db, day.date, { status: next as "done" | "partial" | "swapped" });
    result.statusChanges += 1;
  }
  return result;
}

export async function resolveSuggestion(db: DB, date: string, source: string, action: "accept" | "dismiss") {
  const row = (await db.prepare("SELECT * FROM plan_checks WHERE date = ? AND source = ?").get(date, source)) as Row | undefined;
  if (!row || !row.suggestion) throw new Error("No suggestion for that day");
  if (action === "dismiss") {
    await db.prepare("UPDATE plan_checks SET suggestion_state = 'dismissed' WHERE date = ? AND source = ?").run(date, source);
    return { ok: true };
  }
  if (row.suggestion_kind === "move" && row.suggestion_target) {
    const { movePlanSession } = await import("./plan-move");
    await movePlanSession(db, date, row.suggestion_target);
  }
  await db.prepare("UPDATE plan_checks SET suggestion_state = 'accepted' WHERE date = ? AND source = ?").run(date, source);
  return { ok: true };
}
