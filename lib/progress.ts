import { ATHLETE } from "./athlete";
import { addDays } from "./dates";
import { weeklyNutrition, type NutritionWeek } from "./nutrition";
import type { Activity, BodyMeasure, DailyLog, FoodLog, PlanDay } from "./types";

export type WeekKm = {
  week: number;
  start: string;
  end: string;
  plannedKm: number;
  actualKm: number;
};

export type LongRunPoint = {
  date: string;
  title: string;
  plannedKm: number;
  actualKm: number | null;
};

export type Point = { date: string; value: number };

export type ProgressReport = {
  adherence: { hit: number; total: number; pct: number };
  openDays: { date: string; title: string }[];
  weeks: WeekKm[];
  longRuns: LongRunPoint[];
  weight: Point[];
  bodyFat: Point[];
  restingHr: Point[];
  readiness: Point[];
  hrv: Point[];
  sleep: Point[];
  nutrition: NutritionWeek[];
  targets: {
    weightLow: number;
    weightHigh: number;
    bfLow: number;
    bfHigh: number;
  };
};

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function adherence(plan: PlanDay[], today: string): ProgressReport["adherence"] {
  const considered = plan.filter((day) => day.date <= today);
  let hit = 0;
  for (const day of considered) {
    if (day.status === "done" || day.status === "swapped") {
      hit += 1;
    } else if (day.sessionType === "rest" && day.status !== "skipped" && day.date < today) {
      hit += 1;
    }
  }
  const total = considered.length;
  return { hit, total, pct: total ? Math.round((hit / total) * 100) : 0 };
}

export function openDays(plan: PlanDay[], today: string): { date: string; title: string }[] {
  return plan
    .filter(
      (day) =>
        day.date < today &&
        day.sessionType !== "rest" &&
        day.status === "planned",
    )
    .map((day) => ({ date: day.date, title: day.title }));
}

export function weeklyKm(plan: PlanDay[], activities: Activity[]): WeekKm[] {
  const weeks: WeekKm[] = [];
  for (let week = 1; week <= 8; week += 1) {
    const days = plan.filter((day) => day.week === week);
    if (!days.length) continue;
    const start = days[0].date;
    const end = days[days.length - 1].date;
    const plannedKm = round1(days.reduce((sum, day) => sum + (day.km ?? 0), 0));
    const actualKm = round1(
      activities
        .filter((activity) => activity.kind === "run" && activity.date >= start && activity.date <= end)
        .reduce((sum, activity) => sum + (activity.distanceKm ?? 0), 0),
    );
    weeks.push({ week, start, end, plannedKm, actualKm });
  }
  return weeks;
}

export function longRunSeries(plan: PlanDay[], activities: Activity[]): LongRunPoint[] {
  return plan
    .filter((day) => day.sessionType === "long_run" || day.sessionType === "rehearsal" || day.sessionType === "race")
    .map((day) => {
      const actual = activities
        .filter((activity) => activity.kind === "run" && activity.date === day.date)
        .reduce((sum, activity) => sum + (activity.distanceKm ?? 0), 0);
      return {
        date: day.date,
        title: day.title,
        plannedKm: day.km ?? 0,
        actualKm: actual > 0 ? round1(actual) : null,
      };
    });
}

function seriesFromDaily(
  logs: DailyLog[],
  pick: (log: DailyLog) => number | null,
): Point[] {
  return logs
    .map((log) => {
      const value = pick(log);
      return value == null ? null : { date: log.date, value };
    })
    .filter((point): point is Point => point != null)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function bodySeries(
  measures: BodyMeasure[],
  logs: DailyLog[],
  field: "weightKg" | "bodyFatPct" | "restingHr",
): Point[] {
  const byDate = new Map<string, number>();
  for (const log of logs) {
    const value = log[field === "restingHr" ? "restingHr" : field];
    if (value != null) byDate.set(log.date, value);
  }
  for (const measure of measures) {
    const value = measure[field];
    if (value != null) byDate.set(measure.date, value);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));
}

export function buildProgress(input: {
  today: string;
  plan: PlanDay[];
  activities: Activity[];
  daily: DailyLog[];
  body: BodyMeasure[];
  food: FoodLog[];
}): ProgressReport {
  const block = input.plan.filter((day) => day.week >= 1);
  return {
    adherence: adherence(block, input.today),
    openDays: openDays(block, input.today),
    weeks: weeklyKm(block, input.activities),
    longRuns: longRunSeries(block, input.activities),
    weight: bodySeries(input.body, input.daily, "weightKg"),
    bodyFat: bodySeries(input.body, input.daily, "bodyFatPct"),
    restingHr: bodySeries(input.body, input.daily, "restingHr"),
    readiness: seriesFromDaily(input.daily, (log) => log.readiness),
    hrv: seriesFromDaily(input.daily, (log) => log.hrv),
    sleep: seriesFromDaily(input.daily, (log) => log.sleepHours),
    nutrition: weeklyNutrition(block, input.food, input.today),
    targets: {
      weightLow: ATHLETE.targetWeightLow,
      weightHigh: ATHLETE.targetWeightHigh,
      bfLow: ATHLETE.targetBfLow,
      bfHigh: ATHLETE.targetBfHigh,
    },
  };
}

export function planEnd(planStart: string): string {
  return addDays(planStart, 55);
}
