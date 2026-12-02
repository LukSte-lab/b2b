import type { FoodLog, PlanDay } from "./types";

export type MacroTotals = {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
};

export type MacroTargets = MacroTotals;

export function withinTenPercent(actual: number, target: number): boolean {
  if (target <= 0) return actual === 0;
  return Math.abs(actual - target) / target <= 0.1 + 1e-9;
}

export function plateOnTarget(logged: MacroTotals, target: MacroTargets): boolean {
  return (
    withinTenPercent(logged.kcal, target.kcal) &&
    withinTenPercent(logged.proteinG, target.proteinG) &&
    withinTenPercent(logged.carbsG, target.carbsG) &&
    withinTenPercent(logged.fatG, target.fatG)
  );
}

export function remaining(actual: number, target: number): number {
  return target - actual;
}

export function sumMeals(meals: Pick<FoodLog, "kcal" | "proteinG" | "carbsG" | "fatG">[]): MacroTotals {
  return meals.reduce(
    (total, meal) => ({
      kcal: total.kcal + meal.kcal,
      proteinG: total.proteinG + meal.proteinG,
      carbsG: total.carbsG + meal.carbsG,
      fatG: total.fatG + meal.fatG,
    }),
    { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );
}

export type NutritionWeek = {
  week: number;
  days: number;
  onTarget: number;
  pct: number;
};

/** Days up to today in weeks 1–8. A day counts only when every macro is within 10% of that day's plate. */
export function weeklyNutrition(
  plan: PlanDay[],
  meals: FoodLog[],
  today: string,
): NutritionWeek[] {
  const block = plan.filter((day) => day.week >= 1 && day.week <= 8);
  const weeks: NutritionWeek[] = [];
  for (let week = 1; week <= 8; week += 1) {
    const days = block.filter((day) => day.week === week && day.date <= today);
    if (!days.length) {
      weeks.push({ week, days: 0, onTarget: 0, pct: 0 });
      continue;
    }
    let onTarget = 0;
    for (const day of days) {
      const logged = sumMeals(meals.filter((meal) => meal.date === day.date));
      if (plateOnTarget(logged, day)) onTarget += 1;
    }
    weeks.push({
      week,
      days: days.length,
      onTarget,
      pct: Math.round((onTarget / days.length) * 100),
    });
  }
  return weeks;
}
