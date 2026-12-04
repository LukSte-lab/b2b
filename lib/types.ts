export const SESSION_TYPES = [
  "rest",
  "easy_run",
  "threshold",
  "goal_pace",
  "long_run",
  "rehearsal",
  "shakeout",
  "race",
  "gym_chest",
  "gym_back",
  "gym_light",
  "ride",
  "hike",
] as const;

export type SessionType = (typeof SESSION_TYPES)[number];

export const DAY_TYPES = ["rest", "train", "ride", "long", "load"] as const;
export type DayType = (typeof DAY_TYPES)[number];

export const PLAN_STATUSES = ["planned", "done", "partial", "swapped", "skipped"] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

export const ACTIVITY_KINDS = ["run", "gym", "ride", "hike", "other"] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export const MEAL_TYPES = [
  "breakfast",
  "snack",
  "lunch",
  "dinner",
  "pre-session",
  "during",
  "post-session",
] as const;
export type MealType = (typeof MEAL_TYPES)[number];

export const CONFIDENCE = ["high", "medium", "low"] as const;
export type Confidence = (typeof CONFIDENCE)[number];

export type PlanDay = {
  date: string;
  week: number;
  weekday: string;
  sessionType: SessionType;
  title: string;
  detail: string;
  km: number | null;
  targetHr: string | null;
  durationMin: number | null;
  startTime: string;
  kcal: number;
  carbsG: number;
  carbsMin: number;
  carbsMax: number;
  proteinG: number;
  fatG: number;
  fuelling: string;
  dayType: DayType;
  status: PlanStatus;
  swapNote: string | null;
  edited: boolean;
};

export type Activity = {
  id: string;
  date: string;
  kind: ActivityKind;
  name: string;
  durationMin: number | null;
  distanceKm: number | null;
  paceSecPerKm: number | null;
  avgHr: number | null;
  maxHr: number | null;
  trainingEffectAerobic: number | null;
  trainingEffectAnaerobic: number | null;
  trainingLoad: number | null;
  calories: number | null;
  notes: string | null;
  source: string;
  externalKey: string | null;
  createdAt: string;
  updatedAt: string;
};

export type DailyLog = {
  date: string;
  readiness: number | null;
  hrv: number | null;
  sleepHours: number | null;
  sleepScore: number | null;
  restingHr: number | null;
  acuteLoad: number | null;
  weightKg: number | null;
  bodyFatPct: number | null;
  adherence: string | null;
  coachNote: string | null;
  updatedAt: string;
};

export type FoodLog = {
  id: string;
  date: string;
  time: string;
  mealType: MealType;
  foods: string;
  portions: string | null;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  confidence: Confidence;
  note: string | null;
  photoId: string | null;
  externalKey: string | null;
  createdAt: string;
  updatedAt: string;
};

export type BodyMeasure = {
  id: string;
  date: string;
  weightKg: number | null;
  bodyFatPct: number | null;
  waistCm: number | null;
  chestCm: number | null;
  hipsCm: number | null;
  armsCm: number | null;
  thighCm: number | null;
  restingHr: number | null;
  note: string | null;
  externalKey: string | null;
  createdAt: string;
};

export type Benchmark = {
  key: string;
  label: string;
  value: string;
  group: string;
  sortOrder: number;
};

export type Profile = {
  name: string;
  age: number;
  heightCm: number;
  city: string;
  timezone: string;
  easyHr: number;
  thresholdHr: number;
  goalPace: string;
  goalTime: string;
  raceName: string;
  raceDate: string;
  raceStart: string;
  racePlace: string;
  raceBatch: string;
  raceCutoff: string;
  raceKm: number;
  targetWeightLow: number;
  targetWeightHigh: number;
  targetBfLow: number;
  targetBfHigh: number;
  startWeightKg: number;
  startBodyFat: number;
  startMeasureDate: string;
  planStart: string;
  sessionsAt: string;
};

export type MacroTarget = {
  kcal: number;
  carbsG: number;
  carbsMin: number;
  carbsMax: number;
  proteinG: number;
  fatG: number;
  dayType: DayType;
};

export type MacroLogged = {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
};

export const SESSION_LABELS: Record<SessionType, string> = {
  rest: "Rest",
  easy_run: "Easy run",
  threshold: "Threshold",
  goal_pace: "Goal pace",
  long_run: "Long run",
  rehearsal: "Rehearsal",
  shakeout: "Shakeout",
  race: "Race",
  gym_chest: "Gym · Chest & triceps",
  gym_back: "Gym · Back & biceps",
  gym_light: "Gym · light",
  ride: "Ride",
  hike: "Hike",
};

export const DAY_TYPE_LABELS: Record<DayType, string> = {
  rest: "Rest day",
  train: "Run or gym day",
  ride: "Ride day",
  long: "Long-run day",
  load: "Carb-load day",
};

export const MEAL_LABELS: Record<MealType, string> = {
  breakfast: "Breakfast",
  snack: "Snack",
  lunch: "Lunch",
  dinner: "Dinner",
  "pre-session": "Pre-session",
  during: "During",
  "post-session": "Post-session",
};

export type StoredCheck = {
  date: string;
  source: "garmin" | "lyfta";
  verdict: "done" | "partial" | "swapped" | "missed";
  reason: string;
  suggestion: string | null;
  suggestionKind: string | null;
  suggestionTarget: string | null;
  suggestionState: string | null;
  updatedAt: string;
};

