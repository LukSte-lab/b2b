import type { DB } from "../db";
import { addDays, dubaiToday } from "../dates";
import { reconcilePlan } from "../checks-store";
import type { LyftaExercise, LyftaWorkout } from "../plan-check";

const LYFTA_BASE = "https://my.lyfta.app";
const PLAN_START = "2026-11-30";
const LYFTA_START = "2026-11-22";

export type LyftaStatus = {
  configured: boolean;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  summary: string | null;
  workouts: number;
};

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function dubaiDateOf(utcIso: string): string {
  const iso = utcIso.trim().replace(" ", "T");
  const t = Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(iso) ? iso : `${iso}Z`);
  if (!Number.isFinite(t)) return utcIso.slice(0, 10);
  return new Date(t + 4 * 3600_000).toISOString().slice(0, 10);
}

type RawSet = { weight?: unknown; reps?: unknown; duration?: unknown; is_completed?: unknown };
type RawExercise = { excercise_name?: unknown; exercise_name?: unknown; sets?: RawSet[] };
type RawWorkout = { id?: unknown; title?: unknown; workout_perform_date?: unknown; total_volume?: unknown; exercises?: RawExercise[] };

/** Older Lyfta workouts often have is_completed=false even when weight and reps were logged. */
function setLogged(s: RawSet): boolean {
  if (s.is_completed === true) return true;
  return num(s.weight) != null || num(s.reps) != null || Boolean(s.duration && String(s.duration).trim());
}

export function parseLyftaWorkouts(payload: unknown): { workouts: LyftaWorkout[]; totalPages: number } {
  const root = (payload ?? {}) as { workouts?: RawWorkout[]; data?: RawWorkout[]; total_pages?: unknown };
  const list = Array.isArray(root.workouts) ? root.workouts : Array.isArray(root.data) ? root.data : [];
  const workouts: LyftaWorkout[] = [];
  for (const raw of list) {
    if (raw.id === undefined || raw.id === null || !raw.workout_perform_date) continue;
    const exercises: LyftaExercise[] = [];
    let sets = 0;
    for (const ex of raw.exercises ?? []) {
      const name = String(ex.excercise_name ?? ex.exercise_name ?? "Exercise").trim() || "Exercise";
      const done = (ex.sets ?? []).filter(setLogged);
      let best: RawSet | null = null;
      for (const s of done) if (!best || (num(s.weight) ?? 0) >= (num(best.weight) ?? 0)) best = s;
      sets += done.length;
      exercises.push({ name, sets: done.length, bestWeight: best ? num(best.weight) : null, bestReps: best ? num(best.reps) : null });
    }
    workouts.push({
      id: String(raw.id),
      date: dubaiDateOf(String(raw.workout_perform_date)),
      title: String(raw.title ?? "Workout").trim() || "Workout",
      exercises,
      volume: num(raw.total_volume),
      sets,
    });
  }
  return { workouts, totalPages: Number(root.total_pages ?? 1) || 1 };
}

export async function saveLyftaWorkouts(db: DB, workouts: LyftaWorkout[]) {
  const now = new Date().toISOString();
  for (const w of workouts) {
    await db
      .prepare(
        `INSERT INTO lyfta_workouts (id, date, title, exercises_json, volume, sets, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET date = excluded.date, title = excluded.title, exercises_json = excluded.exercises_json,
           volume = excluded.volume, sets = excluded.sets, updated_at = excluded.updated_at`,
      )
      .run(w.id, w.date, w.title, JSON.stringify(w.exercises), w.volume, w.sets, now);
  }
}

export async function readIntegrationStatus(db: DB, id: "lyfta" | "sheet") {
  const row = (await db.prepare("SELECT * FROM integration_status WHERE id = ?").get(id)) as
    | { last_attempt_at: string | null; last_success_at: string | null; last_error: string | null; summary: string | null }
    | undefined;
  return {
    lastAttemptAt: row?.last_attempt_at ?? null,
    lastSuccessAt: row?.last_success_at ?? null,
    lastError: row?.last_error ?? null,
    summary: row?.summary ?? null,
  };
}

export async function writeIntegrationStatus(
  db: DB,
  id: "lyfta" | "sheet",
  patch: { attempt?: boolean; success?: boolean; error?: string | null; summary?: string | null },
) {
  const now = new Date().toISOString();
  await db.prepare("INSERT OR IGNORE INTO integration_status (id) VALUES (?)").run(id);
  if (patch.attempt) await db.prepare("UPDATE integration_status SET last_attempt_at = ? WHERE id = ?").run(now, id);
  if (patch.success) await db.prepare("UPDATE integration_status SET last_success_at = ?, last_error = NULL WHERE id = ?").run(now, id);
  if (patch.error !== undefined) await db.prepare("UPDATE integration_status SET last_error = ? WHERE id = ?").run(patch.error, id);
  if (patch.summary !== undefined) await db.prepare("UPDATE integration_status SET summary = ? WHERE id = ?").run(patch.summary, id);
}

export function lyftaKey(): string | null {
  return process.env.LYFTA_API_KEY?.trim() || null;
}

export async function readLyftaStatus(db: DB): Promise<LyftaStatus> {
  const status = await readIntegrationStatus(db, "lyfta");
  const count = (await db.prepare("SELECT COUNT(*) AS n FROM lyfta_workouts").get()) as { n: number };
  const configured = Boolean(lyftaKey());
  return {
    configured,
    ...status,
    lastError: configured ? status.lastError : "Lyfta not connected yet",
    workouts: count?.n ?? 0,
  };
}

async function fetchPage(key: string, from: string, to: string, page: number): Promise<unknown> {
  const url = new URL("/api/v1/workouts", LYFTA_BASE);
  url.searchParams.set("from", from);
  url.searchParams.set("to", to);
  url.searchParams.set("limit", "100");
  url.searchParams.set("page", String(page));
  const res = await fetch(url, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" } });
  if (res.status === 401 || res.status === 403) throw new Error("Lyfta rejected the API key. Make a new key at my.lyfta.app/community/api.");
  if (res.status === 429) throw new Error("Lyfta rate limit reached. Try again in a minute.");
  if (!res.ok) throw new Error(`Lyfta answered ${res.status}.`);
  return res.json();
}

/** Pull Lyfta workouts from 22 Nov through today, then check gym days. */
export async function syncLyfta(db: DB, today = dubaiToday()): Promise<LyftaStatus> {
  const key = lyftaKey();
  if (!key) return readLyftaStatus(db);
  await writeIntegrationStatus(db, "lyfta", { attempt: true });
  try {
    const from = addDays(LYFTA_START, -1); // UTC day before 22 Nov, so Dubai early mornings are included
    const to = addDays(today, 1);
    const all: LyftaWorkout[] = [];
    for (let page = 1; page <= 10; page += 1) {
      const parsed = parseLyftaWorkouts(await fetchPage(key, from, to, page));
      all.push(...parsed.workouts);
      if (page >= parsed.totalPages) break;
    }
    await saveLyftaWorkouts(db, all);
    const checked = await reconcilePlan(db, today);
    const gymDays = new Set(all.filter((w) => w.date >= PLAN_START && w.date <= today).map((w) => w.date)).size;
    await writeIntegrationStatus(db, "lyfta", {
      success: true,
      summary: `${all.length} Lyfta workout${all.length === 1 ? "" : "s"} read, ${gymDays} gym day${gymDays === 1 ? "" : "s"} in the plan, ${checked.checked} plan checks`,
    });
  } catch (error) {
    await writeIntegrationStatus(db, "lyfta", { error: error instanceof Error ? error.message : "Lyfta sync failed." });
  }
  return readLyftaStatus(db);
}
