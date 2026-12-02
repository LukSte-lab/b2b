import { CARB_LOAD_DATES } from "./athlete";
import type { DayType, MacroTarget, SessionType } from "./types";

type Preset = {
  kcal: number;
  carbsG: number;
  carbsMin: number;
  carbsMax: number;
  proteinG: number;
};

export const MACRO_PRESETS: Record<DayType, Preset> = {
  rest: { kcal: 2050, carbsG: 190, carbsMin: 190, carbsMax: 190, proteinG: 160 },
  train: { kcal: 2300, carbsG: 240, carbsMin: 240, carbsMax: 240, proteinG: 160 },
  ride: { kcal: 2350, carbsG: 270, carbsMin: 270, carbsMax: 270, proteinG: 160 },
  long: { kcal: 2600, carbsG: 350, carbsMin: 340, carbsMax: 360, proteinG: 160 },
  load: { kcal: 3000, carbsG: 515, carbsMin: 470, carbsMax: 560, proteinG: 140 },
};

/** Fat fills the calories left after the carb and protein targets. */
export function fatGrams(kcal: number, carbsG: number, proteinG: number): number {
  return Math.round((kcal - carbsG * 4 - proteinG * 4) / 9);
}

export function macrosFor(dayType: DayType): MacroTarget {
  const preset = MACRO_PRESETS[dayType];
  return {
    dayType,
    ...preset,
    fatG: fatGrams(preset.kcal, preset.carbsG, preset.proteinG),
  };
}

export function dayTypeFor(date: string, sessionType: SessionType): DayType {
  if ((CARB_LOAD_DATES as readonly string[]).includes(date) && sessionType === "rest") {
    return "load";
  }
  switch (sessionType) {
    case "rest":
      return "rest";
    case "ride":
      return "ride";
    case "long_run":
    case "race":
      return "long";
    case "rehearsal":
      return "long";
    default:
      return "train";
  }
}

export function carbsLabel(target: Pick<MacroTarget, "carbsG" | "carbsMin" | "carbsMax">): string {
  if (target.carbsMin === target.carbsMax) return `${target.carbsG} g`;
  return `${target.carbsMin}–${target.carbsMax} g`;
}
