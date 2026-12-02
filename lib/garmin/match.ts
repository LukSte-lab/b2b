import type { Activity, ActivityKind, PlanDay, PlanStatus } from "../types";

export function expectedKinds(day: PlanDay): ActivityKind[] {
  if (day.sessionType === "rest") return [];
  const text = `${day.title} ${day.detail} ${day.sessionType}`.toLowerCase();
  const kinds: ActivityKind[] = [];
  const wantsRun =
    ["easy_run", "threshold", "goal_pace", "long_run", "rehearsal", "shakeout", "race"].includes(day.sessionType) ||
    text.includes("run") ||
    text.includes("treadmill");
  const wantsGym =
    day.sessionType.startsWith("gym") ||
    text.includes("strength") ||
    text.includes("biceps") ||
    text.includes("triceps") ||
    text.includes("chest") ||
    text.includes("shoulder");
  const wantsRide = day.sessionType === "ride" || /\bride\b|\bspin\b/.test(text);
  const wantsHike = day.sessionType === "hike" || text.includes("hike");
  if (wantsRun) kinds.push("run");
  if (wantsGym) kinds.push("gym");
  if (wantsRide) kinds.push("ride");
  if (wantsHike) kinds.push("hike");
  return kinds;
}

function sum(values: Array<number | null>): number {
  return values.reduce<number>((total, value) => total + (value ?? 0), 0);
}

function kindSatisfied(kind: ActivityKind, day: PlanDay, activities: Activity[]): boolean {
  const matches = activities.filter((activity) => activity.kind === kind);
  if (!matches.length) return false;
  if (kind === "run" && day.km && day.km > 0) {
    return sum(matches.map((activity) => activity.distanceKm)) >= day.km * 0.6;
  }
  if (kind === "run" && day.durationMin && day.durationMin > 0 && !day.km) {
    return sum(matches.map((activity) => activity.durationMin)) >= day.durationMin * 0.6;
  }
  return true;
}

/** null means leave the day's status alone. */
export function judgePlanStatus(day: PlanDay, activities: Activity[]): PlanStatus | null {
  if (day.status === "swapped" || day.status === "skipped") return null;
  const expected = expectedKinds(day);
  if (!expected.length) return null;
  const hits = expected.filter((kind) => kindSatisfied(kind, day, activities));
  if (hits.length === expected.length) return day.status === "done" ? null : "done";
  const touched = activities.some((activity) => expected.includes(activity.kind));
  if ((hits.length > 0 || touched) && day.status !== "done") return day.status === "partial" ? null : "partial";
  return null;
}
