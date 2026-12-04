import { addDays, daysBetween } from "./dates";
import type { Activity, PlanDay, PlanStatus } from "./types";

export type Verdict = "done" | "partial" | "swapped" | "missed";
export type Part = "cardio" | "gym";

export type LyftaExercise = { name: string; sets: number; bestWeight: number | null; bestReps: number | null };
export type LyftaWorkout = { id: string; date: string; title: string; exercises: LyftaExercise[]; volume: number | null; sets: number };

export type CheckDraft = {
  date: string;
  source: "garmin" | "lyfta";
  verdict: Verdict;
  reason: string;
  status: PlanStatus | null;
  suggestion: { text: string; kind: "move"; target: string } | null;
};

const RUN_TYPES = ["easy_run", "threshold", "goal_pace", "long_run", "rehearsal", "shakeout", "race"];

export function plannedParts(day: PlanDay): Part[] {
  if (day.sessionType === "rest") return [];
  const text = `${day.title} ${day.detail} ${day.sessionType}`.toLowerCase();
  const parts: Part[] = [];
  const run = RUN_TYPES.includes(day.sessionType) || /\brun\b|treadmill/.test(text);
  const ride = day.sessionType === "ride" || /\bride\b|\bspin\b/.test(text);
  const gym = day.sessionType.startsWith("gym") || /strength|biceps|triceps|chest|shoulder/.test(text);
  if (run || ride) parts.push("cardio");
  if (gym) parts.push("gym");
  if (!parts.length && day.sessionType === "hike") parts.push("cardio");
  return parts;
}

function cardioKind(day: PlanDay): "run" | "ride" | "hike" {
  if (day.sessionType === "ride" || /\bride\b|\bspin\b/.test(`${day.title} ${day.detail}`.toLowerCase())) return "ride";
  if (day.sessionType === "hike") return "hike";
  return "run";
}

/** Planned treadmill minutes when the plan gives a duration range but no distance. */
export function plannedMinutes(day: PlanDay): { min: number; max: number } | null {
  if (day.km) return null;
  const text = `${day.title} ${day.detail}`;
  const range = text.match(/(\d+)\s*[–-]\s*(\d+)\s*min/);
  if (range) return { min: Number(range[1]), max: Number(range[2]) };
  const one = text.match(/(\d+)\s*min/);
  if (one) return { min: Number(one[1]), max: Number(one[1]) };
  if (day.durationMin) return { min: day.durationMin, max: day.durationMin };
  return null;
}

/** HR band for the working part of the session, from the plan's target HR text. */
export function hrBand(day: PlanDay): { low: number; high: number; label: string } | null {
  const text = day.targetHr ?? "";
  const range = text.match(/(\d{3})\s*[–-]\s*(\d{3})/);
  if (range) return { low: Number(range[1]), high: Number(range[2]), label: `${range[1]}–${range[2]}` };
  const under = text.match(/under\s+(\d{3})/i);
  if (under) return { low: 0, high: Number(under[1]), label: `under ${under[1]}` };
  return null;
}

function fmtKm(km: number): string {
  return `${(Math.round(km * 10) / 10).toFixed(1)}`;
}

function dayLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

type Cardio = { verdict: Verdict; reason: string };

function judgeCardio(day: PlanDay, acts: Activity[]): Cardio | null {
  const kind = cardioKind(day);
  const mine = acts.filter((a) => a.kind === kind);
  if (!mine.length) return null;
  const km = mine.reduce((s, a) => s + (a.distanceKm ?? 0), 0);
  const min = mine.reduce((s, a) => s + (a.durationMin ?? 0), 0);
  const avgHr = (() => {
    const withHr = mine.filter((a) => a.avgHr);
    if (!withHr.length) return null;
    const weight = withHr.reduce((s, a) => s + (a.durationMin ?? 1), 0);
    return Math.round(withHr.reduce((s, a) => s + (a.avgHr ?? 0) * (a.durationMin ?? 1), 0) / weight);
  })();
  const band = hrBand(day);
  const hot = band && avgHr != null && avgHr > band.high + 3;
  const hrNote = hot ? `, avg HR ${avgHr} vs target ${band!.label} (ran hot)` : band && avgHr != null ? `, avg HR ${avgHr} (target ${band.label})` : "";

  if (day.km && day.km > 0) {
    const ratio = km / day.km;
    const text = `${fmtKm(km)} of ${fmtKm(day.km)} km`;
    if (ratio >= 0.85) return { verdict: "done", reason: `Done: ${text}${hrNote}` };
    return { verdict: "partial", reason: `Partial: ${text}${hrNote}` };
  }
  const optional = /optional/i.test(`${day.title} ${day.detail}`);
  if (optional && !plannedMinutes(day)) return { verdict: "done", reason: `Done: optional ${kind} logged` };
  const planned = plannedMinutes(day);
  if (planned) {
    const text = `${Math.round(min)} min (planned ${planned.min === planned.max ? planned.min : `${planned.min}–${planned.max}`} min)`;
    if (min >= planned.min * 0.85) return { verdict: "done", reason: `Done: ${text}${hrNote}` };
    return { verdict: "partial", reason: `Partial: ${text}${hrNote}` };
  }
  return { verdict: "done", reason: `Done: ${kind} logged${hrNote}` };
}

function otherCardio(acts: Activity[]): Activity | null {
  return acts.find((a) => a.kind === "run" || a.kind === "ride" || a.kind === "hike") ?? null;
}

/** Next day after `from` that is a rest day or an optional session, within a week, not in the past. */
export function nextFreeDay(plan: PlanDay[], from: string, today: string): PlanDay | null {
  const start = from > today ? from : today;
  for (const day of plan) {
    if (day.date <= start) continue;
    if (daysBetween(from, day.date) > 7) break;
    if (day.status !== "planned") continue;
    if (day.sessionType === "rest" || /optional/i.test(`${day.title} ${day.detail}`)) return day;
  }
  return null;
}

export function checkGarmin(
  day: PlanDay,
  actsByDate: Map<string, Activity[]>,
  plan: PlanDay[],
  today: string,
): CheckDraft | null {
  if (day.date < "2026-11-30" || day.date > today) return null;
  if (day.status === "skipped") return null;
  const parts = plannedParts(day);
  const same = actsByDate.get(day.date) ?? [];
  const source = "garmin" as const;

  if (!parts.includes("cardio")) {
    if (day.sessionType === "rest" && otherCardio(same)) {
      const a = otherCardio(same)!;
      return { date: day.date, source, verdict: "partial", reason: `Rest day, but ${a.name}${a.distanceKm ? ` ${fmtKm(a.distanceKm)} km` : ""} was logged`, status: null, suggestion: null };
    }
    return null; // gym-only day: Lyfta decides
  }

  const judged = judgeCardio(day, same);
  if (judged) {
    return { date: day.date, source, ...judged, status: judged.verdict === "done" ? "done" : "partial", suggestion: null };
  }

  // Nothing of the planned kind today. Was it done the day before or after?
  for (const offset of [-1, 1]) {
    const other = addDays(day.date, offset);
    const neighbourPlan = plan.find((p) => p.date === other);
    const acts = actsByDate.get(other) ?? [];
    const kind = cardioKind(day);
    const hit = acts.filter((a) => a.kind === kind);
    if (!hit.length || !neighbourPlan) continue;
    const neighbourWantsSame = plannedParts(neighbourPlan).includes("cardio") && cardioKind(neighbourPlan) === kind;
    if (neighbourWantsSame) continue;
    const km = hit.reduce((s, a) => s + (a.distanceKm ?? 0), 0);
    return {
      date: day.date,
      source,
      verdict: "swapped",
      reason: `Swapped: the planned ${kind} was done on ${dayLabel(other)}${km ? ` (${fmtKm(km)} km)` : ""}`,
      status: "swapped",
      suggestion: null,
    };
  }

  const other = otherCardio(same);
  if (other) {
    return {
      date: day.date,
      source,
      verdict: "swapped",
      reason: `Swapped: planned ${cardioKind(day)}, but ${other.name} was logged`,
      status: "swapped",
      suggestion: null,
    };
  }

  if (day.date < today && (day.status === "planned" || day.status === "partial")) {
    const free = nextFreeDay(plan, day.date, today);
    return {
      date: day.date,
      source,
      verdict: "missed",
      reason: `Missed: no ${cardioKind(day)} logged`,
      status: null,
      suggestion: free
        ? { text: `Move "${day.title}" to ${dayLabel(free.date)} (${free.sessionType === "rest" ? "rest day" : "optional session"})`, kind: "move", target: free.date }
        : null,
    };
  }
  return null;
}

const GROUPS: Record<string, RegExp> = {
  shoulders: /shoulder|delt|lateral raise|overhead press|military|arnold|face pull|front raise|ramena|\brame\b/,
  biceps: /bicep|curl/,
  triceps: /tricep|pushdown|skull|dip/,
  chest: /chest|bench|pec|fly|push[- ]?up|grudi|prsa/,
  back: /\bback\b|row|pull[- ]?up|pulldown|lat |ledja|leđa/,
  legs: /squat|lunge|leg|calf|deadlift|hip thrust|glute|\bnoge\b/,
  core: /core|\bab|plank|crunch|pallof|dead bug|trbusnjaci|trbuh/,
};

export function plannedGroups(day: PlanDay): string[] {
  const text = `${day.title} ${day.detail}`.toLowerCase();
  return Object.entries(GROUPS)
    .filter(([, re]) => re.test(text))
    .map(([name]) => name);
}

function workoutGroups(workout: LyftaWorkout): Set<string> {
  const found = new Set<string>();
  const texts = [workout.title, ...workout.exercises.map((e) => e.name)].map((t) => t.toLowerCase());
  for (const text of texts) {
    for (const [name, re] of Object.entries(GROUPS)) if (re.test(text)) found.add(name);
  }
  return found;
}

function workoutSummary(workouts: LyftaWorkout[]): string {
  const names = workouts.flatMap((w) => w.exercises.map((e) => e.name));
  const sets = workouts.reduce((s, w) => s + w.sets, 0);
  const head = names.slice(0, 3).join(", ");
  return `${workouts.map((w) => w.title).join(" + ")}: ${names.length} exercise${names.length === 1 ? "" : "s"}, ${sets} sets${head ? ` (${head}${names.length > 3 ? "…" : ""})` : ""}`;
}

export function checkLyfta(
  day: PlanDay,
  workoutsByDate: Map<string, LyftaWorkout[]>,
  plan: PlanDay[],
  today: string,
): CheckDraft | null {
  if (day.date < "2026-11-30" || day.date > today) return null;
  if (day.status === "skipped") return null;
  if (!plannedParts(day).includes("gym")) return null;
  const source = "lyfta" as const;
  const same = workoutsByDate.get(day.date) ?? [];
  const wanted = plannedGroups(day);

  if (same.length) {
    const got = new Set(same.flatMap((w) => [...workoutGroups(w)]));
    const overlap = wanted.filter((g) => got.has(g));
    const summary = workoutSummary(same);
    if (!wanted.length || overlap.length) {
      return {
        date: day.date,
        source,
        verdict: "done",
        reason: `Done: Lyfta ${summary}${overlap.length ? `; covers ${overlap.join(" & ")}` : ""}`,
        status: "done",
        suggestion: null,
      };
    }
    return {
      date: day.date,
      source,
      verdict: "swapped",
      reason: `Different session: planned ${wanted.join(" & ")}, Lyfta ${summary}`,
      status: "swapped",
      suggestion: null,
    };
  }

  for (const offset of [-1, 1]) {
    const other = addDays(day.date, offset);
    const neighbour = plan.find((p) => p.date === other);
    const workouts = workoutsByDate.get(other) ?? [];
    if (!workouts.length || !neighbour) continue;
    if (plannedParts(neighbour).includes("gym")) continue;
    return {
      date: day.date,
      source,
      verdict: "swapped",
      reason: `Swapped: the planned gym session was done on ${dayLabel(other)} (Lyfta ${workoutSummary(workouts)})`,
      status: "swapped",
      suggestion: null,
    };
  }

  if (day.date < today && day.status === "planned" && !/optional/i.test(`${day.title} ${day.detail}`)) {
    const free = nextFreeDay(plan, day.date, today);
    return {
      date: day.date,
      source,
      verdict: "missed",
      reason: "Missed: no Lyfta workout logged",
      status: null,
      suggestion: free ? { text: `Move "${day.title}" to ${dayLabel(free.date)}`, kind: "move", target: free.date } : null,
    };
  }
  return null;
}
