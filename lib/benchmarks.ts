import { ATHLETE } from "./athlete";
import { MACRO_PRESETS, fatGrams } from "./macros";
import type { Benchmark } from "./types";

function row(key: string, label: string, value: string, group: string, sortOrder: number): Benchmark {
  return { key, label, value, group, sortOrder };
}

export function benchmarkSeed(): Benchmark[] {
  const macroLine = (label: string, preset: (typeof MACRO_PRESETS)["rest"]) =>
    `${preset.kcal} kcal · ${preset.carbsMin === preset.carbsMax ? preset.carbsG : `${preset.carbsMin}–${preset.carbsMax}`} g carbs · ${preset.proteinG} g protein · ${fatGrams(preset.kcal, preset.carbsG, preset.proteinG)} g fat`;

  return [
    row("race", "Race", ATHLETE.raceName, "Race", 1),
    row("race_date", "Date", "Sunday 24 January 2027", "Race", 2),
    row("race_start", "Start", ATHLETE.raceStart, "Race", 3),
    row("race_place", "Course", ATHLETE.racePlace, "Race", 4),
    row("race_distance", "Distance", `${ATHLETE.raceKm} km`, "Race", 5),
    row("race_batch", "Batch", ATHLETE.raceBatch, "Race", 6),
    row("race_cutoff", "Cut-off", `${ATHLETE.raceCutoff} h`, "Race", 7),
    row("goal_pace", "Goal pace", ATHLETE.goalPace, "Race", 8),
    row("goal_time", "Goal time", ATHLETE.goalTime, "Race", 9),
    row("athlete", "Athlete", `${ATHLETE.name}, ${ATHLETE.age}`, "Athlete", 1),
    row("height", "Height", `${ATHLETE.heightCm} cm`, "Athlete", 2),
    row("home", "Home", `${ATHLETE.city} · ${ATHLETE.timezone}`, "Athlete", 3),
    row("easy_hr", "Easy heart rate", `under ${ATHLETE.easyHr} bpm`, "Athlete", 4),
    row("threshold_hr", "Threshold heart rate", `${ATHLETE.thresholdHr} bpm`, "Athlete", 5),
    row("clock", "Session clock", "06:00 · rehearsals and race 06:30", "Athlete", 6),
    row("week", "Week shape", "Mon rest · Tue run · Wed chest & triceps · Thu run · Fri back & biceps · Sat ride · Sun long", "Athlete", 7),
    row("start_weight", "1 Dec 2026 weight", `${ATHLETE.startWeightKg} kg`, "Targets", 1),
    row("start_bf", "1 Dec 2026 body fat", `${ATHLETE.startBodyFat}%`, "Targets", 2),
    row("aim_weight", "Race-day weight", `${ATHLETE.targetWeightLow}–${ATHLETE.targetWeightHigh} kg`, "Targets", 3),
    row("aim_bf", "Race-day body fat", `${ATHLETE.targetBfLow}–${ATHLETE.targetBfHigh}%`, "Targets", 4),
    row("fuel_rule", "Fuel", "Dates and honey with salt. No gels.", "Fuel", 1),
    row("macro_rest", "Rest", macroLine("Rest", MACRO_PRESETS.rest), "Macros", 1),
    row("macro_train", "Run or gym", macroLine("Train", MACRO_PRESETS.train), "Macros", 2),
    row("macro_ride", "Ride", macroLine("Ride", MACRO_PRESETS.ride), "Macros", 3),
    row("macro_long", "Long run", macroLine("Long", MACRO_PRESETS.long), "Macros", 4),
    row("macro_load", "Carb load", macroLine("Load", MACRO_PRESETS.load), "Macros", 5),
  ];
}
