import type { Profile } from "./types";

export const ATHLETE: Profile = {
  name: "Slobodan Eric",
  age: 50,
  heightCm: 178,
  city: "Dubai",
  timezone: "Asia/Dubai",
  easyHr: 148,
  thresholdHr: 169,
  goalPace: "6:50–6:55/km",
  goalTime: "2:24–2:26",
  raceName: "Burj2Burj",
  raceDate: "2027-01-24",
  raceStart: "06:30",
  racePlace: "Coca-Cola Arena, City Walk to Sunset Beach",
  raceBatch: "Sub 2:30",
  raceCutoff: "3:00",
  raceKm: 21.1,
  targetWeightLow: 89.5,
  targetWeightHigh: 90,
  targetBfLow: 28,
  targetBfHigh: 29,
  startWeightKg: 93.1,
  startBodyFat: 31,
  startMeasureDate: "2026-12-01",
  planStart: "2026-11-30",
  sessionsAt: "06:00",
};

export const PLAN_START = ATHLETE.planStart;
export const RACE_DATE = ATHLETE.raceDate;

/** Rest days that stay on the carb-load plate even if the session is edited back to rest. */
export const CARB_LOAD_DATES = ["2027-01-22", "2027-01-23"] as const;
