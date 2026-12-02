import { addDays, weekdayName } from "./dates";
import { macrosFor } from "./macros";
import { WEEK_DRAFTS } from "./plan-data";
import { PLAN_START, RACE_DATE } from "./athlete";
import type { DayType, PlanDay, SessionType } from "./types";

export type DayDraft = {
  sessionType: SessionType;
  title: string;
  detail: string;
  km?: number | null;
  targetHr?: string | null;
  durationMin?: number | null;
  startTime?: string;
  dayType: DayType;
  fuelling: string;
};

export function buildPlan(): PlanDay[] {
  if (WEEK_DRAFTS.length !== 8) {
    throw new Error(`Expected 8 weeks, got ${WEEK_DRAFTS.length}`);
  }
  const days: PlanDay[] = [];
  WEEK_DRAFTS.forEach((week, weekIndex) => {
    if (week.length !== 7) {
      throw new Error(`Week ${weekIndex + 1} has ${week.length} days`);
    }
    week.forEach((draft, dayIndex) => {
      const date = addDays(PLAN_START, weekIndex * 7 + dayIndex);
      const macros = macrosFor(draft.dayType);
      const isRest = draft.sessionType === "rest";
      days.push({
        date,
        week: weekIndex + 1,
        weekday: weekdayName(date),
        sessionType: draft.sessionType,
        title: draft.title,
        detail: draft.detail,
        km: draft.km ?? null,
        targetHr: draft.targetHr ?? null,
        durationMin: draft.durationMin ?? null,
        startTime: draft.startTime ?? (isRest ? "" : "06:00"),
        kcal: macros.kcal,
        carbsG: macros.carbsG,
        carbsMin: macros.carbsMin,
        carbsMax: macros.carbsMax,
        proteinG: macros.proteinG,
        fatG: macros.fatG,
        fuelling: draft.fuelling,
        dayType: draft.dayType,
        status: "planned",
        swapNote: null,
        edited: false,
      });
    });
  });
  const last = days[days.length - 1];
  if (!last || last.date !== RACE_DATE) {
    throw new Error(`Plan ends on ${last?.date}, expected ${RACE_DATE}`);
  }
  return days;
}

export function weekOf(days: PlanDay[], week: number): PlanDay[] {
  return days.filter((day) => day.week === week);
}
