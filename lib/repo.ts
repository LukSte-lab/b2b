import { randomUUID } from "crypto";
import { ATHLETE, CARB_LOAD_DATES, PLAN_START } from "./athlete";
import { daysBetween, weekdayName } from "./dates";
import {
  activityFromRow,
  benchmarkFromRow,
  bodyFromRow,
  dailyFromRow,
  foodFromRow,
  planFromRow,
  type DB,
} from "./db";
import { dayTypeFor, macrosFor } from "./macros";
import { buildProgress } from "./progress";
import type { ImportBundle, ImportedPlan } from "./sheet-import";
import type {
  Activity,
  ActivityKind,
  Benchmark,
  BodyMeasure,
  Confidence,
  DailyLog,
  DayType,
  FoodLog,
  MealType,
  PlanDay,
  PlanStatus,
  Profile,
  SessionType,
} from "./types";

export class RepoError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const nowIso = () => new Date().toISOString();

export async function getProfile(db: DB): Promise<Profile> {
  const row = await db.prepare("SELECT json FROM profile WHERE id = 1").get() as { json: string } | undefined;
  return row ? (JSON.parse(row.json) as Profile) : ATHLETE;
}

export async function listPlan(db: DB): Promise<PlanDay[]> {
  const rows = await db.prepare("SELECT * FROM plan_days ORDER BY date").all();
  return rows.map((row) => planFromRow(row as Parameters<typeof planFromRow>[0]));
}

export async function getPlanDay(db: DB, date: string): Promise<PlanDay | null> {
  const row = await db.prepare("SELECT * FROM plan_days WHERE date = ?").get(date);
  return row ? planFromRow(row as Parameters<typeof planFromRow>[0]) : null;
}

export type PlanPatch = Partial<
  Pick<
    PlanDay,
    | "sessionType"
    | "title"
    | "detail"
    | "km"
    | "targetHr"
    | "durationMin"
    | "startTime"
    | "fuelling"
    | "dayType"
    | "status"
    | "swapNote"
    | "kcal"
    | "carbsG"
    | "carbsMin"
    | "carbsMax"
    | "proteinG"
    | "fatG"
  >
>;

async function writePlan(db: DB, day: PlanDay) {
  await db.prepare(`
    UPDATE plan_days SET
      session_type = @sessionType,
      title = @title,
      detail = @detail,
      km = @km,
      target_hr = @targetHr,
      duration_min = @durationMin,
      start_time = @startTime,
      kcal = @kcal,
      carbs_g = @carbsG,
      carbs_min = @carbsMin,
      carbs_max = @carbsMax,
      protein_g = @proteinG,
      fat_g = @fatG,
      fuelling = @fuelling,
      day_type = @dayType,
      status = @status,
      swap_note = @swapNote,
      edited = @edited
    WHERE date = @date
  `).run({ ...day, edited: day.edited ? 1 : 0 });
}

function withLoadOverride(day: PlanDay): PlanDay {
  if ((CARB_LOAD_DATES as readonly string[]).includes(day.date) && day.sessionType === "rest") {
    const macros = macrosFor("load");
    const generic = day.title === "Rest" || day.title === "Rest · carb load";
    return { ...day, ...macros, title: generic ? "Rest · carb load" : day.title };
  }
  return day;
}

export async function updatePlanDay(db: DB, date: string, patch: PlanPatch): Promise<PlanDay> {
  const current = await getPlanDay(db, date);
  if (!current) throw new RepoError("No plan day for that date", 404);
  let next: PlanDay = { ...current, ...patch, edited: true };
  if (patch.sessionType && patch.dayType == null) {
    next.dayType = dayTypeFor(date, patch.sessionType);
  }
  if (patch.dayType || (patch.sessionType && patch.kcal == null)) {
    const macros = macrosFor(next.dayType);
    next = {
      ...next,
      kcal: patch.kcal ?? macros.kcal,
      carbsG: patch.carbsG ?? macros.carbsG,
      carbsMin: patch.carbsMin ?? macros.carbsMin,
      carbsMax: patch.carbsMax ?? macros.carbsMax,
      proteinG: patch.proteinG ?? macros.proteinG,
      fatG: patch.fatG ?? macros.fatG,
    };
  }
  next = withLoadOverride(next);
  await writePlan(db, next);
  if (patch.status) {
    await mergeDaily(db, date, { adherence: patch.status === "planned" ? null : patch.status });
  }
  return (await getPlanDay(db, date))!;
}

const SWAP_FIELDS = [
  "sessionType",
  "title",
  "detail",
  "km",
  "targetHr",
  "durationMin",
  "startTime",
  "kcal",
  "carbsG",
  "carbsMin",
  "carbsMax",
  "proteinG",
  "fatG",
  "fuelling",
  "dayType",
] as const;

export async function swapPlanDays(db: DB, a: string, b: string): Promise<PlanDay[]> {
  if (a === b) throw new RepoError("Pick two different days");
  const left = await getPlanDay(db, a);
  const right = await getPlanDay(db, b);
  if (!left || !right) throw new RepoError("Both days need to be on the plan", 404);
  await db.transaction(async () => {
    let nextLeft: PlanDay = { ...left, status: "swapped", edited: true, swapNote: `Swapped with ${b}` };
    let nextRight: PlanDay = { ...right, status: "swapped", edited: true, swapNote: `Swapped with ${a}` };
    for (const field of SWAP_FIELDS) {
      const saved = nextLeft[field];
      (nextLeft as PlanDay)[field] = nextRight[field] as never;
      (nextRight as PlanDay)[field] = saved as never;
    }
    nextLeft = withLoadOverride(nextLeft);
    nextRight = withLoadOverride(nextRight);
    await writePlan(db, nextLeft);
    await writePlan(db, nextRight);
    await mergeDaily(db, a, { adherence: "swapped" });
    await mergeDaily(db, b, { adherence: "swapped" });
  });
  return [(await getPlanDay(db, a))!, (await getPlanDay(db, b))!];
}

export type ActivityInput = {
  date: string;
  kind: ActivityKind;
  name: string;
  durationMin?: number | null;
  distanceKm?: number | null;
  paceSecPerKm?: number | null;
  avgHr?: number | null;
  maxHr?: number | null;
  trainingEffectAerobic?: number | null;
  trainingEffectAnaerobic?: number | null;
  trainingLoad?: number | null;
  calories?: number | null;
  notes?: string | null;
  source?: string;
  externalKey?: string | null;
};

function activityParams(id: string, input: ActivityInput, createdAt: string, updatedAt: string) {
  return {
    id,
    date: input.date,
    kind: input.kind,
    name: input.name,
    durationMin: input.durationMin ?? null,
    distanceKm: input.distanceKm ?? null,
    paceSecPerKm: input.paceSecPerKm ?? null,
    avgHr: input.avgHr ?? null,
    maxHr: input.maxHr ?? null,
    teAerobic: input.trainingEffectAerobic ?? null,
    teAnaerobic: input.trainingEffectAnaerobic ?? null,
    trainingLoad: input.trainingLoad ?? null,
    calories: input.calories ?? null,
    notes: input.notes ?? null,
    source: input.source ?? "manual",
    externalKey: input.externalKey ?? null,
    createdAt,
    updatedAt,
  };
}

const INSERT_ACTIVITY = `
  INSERT INTO activities (
    id, date, kind, name, duration_min, distance_km, pace_sec_per_km, avg_hr, max_hr,
    te_aerobic, te_anaerobic, training_load, calories, notes, source, external_key, created_at, updated_at
  ) VALUES (
    @id, @date, @kind, @name, @durationMin, @distanceKm, @paceSecPerKm, @avgHr, @maxHr,
    @teAerobic, @teAnaerobic, @trainingLoad, @calories, @notes, @source, @externalKey, @createdAt, @updatedAt
  )
`;

export async function listActivities(db: DB, from?: string, to?: string): Promise<Activity[]> {
  const rows = await db
    .prepare(
      `SELECT * FROM activities
       WHERE date >= COALESCE(?, date) AND date <= COALESCE(?, date)
       ORDER BY date, created_at`,
    )
    .all(from ?? null, to ?? null);
  return rows.map((row) => activityFromRow(row as Parameters<typeof activityFromRow>[0]));
}

export async function getActivity(db: DB, id: string): Promise<Activity | null> {
  const row = await db.prepare("SELECT * FROM activities WHERE id = ?").get(id);
  return row ? activityFromRow(row as Parameters<typeof activityFromRow>[0]) : null;
}

export async function createActivity(db: DB, input: ActivityInput): Promise<Activity> {
  if (input.externalKey) {
    const existing = await db.prepare("SELECT id FROM activities WHERE external_key = ?").get(input.externalKey) as
      | { id: string }
      | undefined;
    if (existing) return await updateActivity(db, existing.id, input);
  }
  const id = randomUUID();
  const stamp = nowIso();
  await db.prepare(INSERT_ACTIVITY).run(activityParams(id, input, stamp, stamp));
  return (await getActivity(db, id))!;
}

export async function updateActivity(db: DB, id: string, patch: Partial<ActivityInput>): Promise<Activity> {
  const current = await getActivity(db, id);
  if (!current) throw new RepoError("Activity not found", 404);
  const next: ActivityInput = {
    date: patch.date ?? current.date,
    kind: patch.kind ?? current.kind,
    name: patch.name ?? current.name,
    durationMin: patch.durationMin !== undefined ? patch.durationMin : current.durationMin,
    distanceKm: patch.distanceKm !== undefined ? patch.distanceKm : current.distanceKm,
    paceSecPerKm: patch.paceSecPerKm !== undefined ? patch.paceSecPerKm : current.paceSecPerKm,
    avgHr: patch.avgHr !== undefined ? patch.avgHr : current.avgHr,
    maxHr: patch.maxHr !== undefined ? patch.maxHr : current.maxHr,
    trainingEffectAerobic:
      patch.trainingEffectAerobic !== undefined ? patch.trainingEffectAerobic : current.trainingEffectAerobic,
    trainingEffectAnaerobic:
      patch.trainingEffectAnaerobic !== undefined ? patch.trainingEffectAnaerobic : current.trainingEffectAnaerobic,
    trainingLoad: patch.trainingLoad !== undefined ? patch.trainingLoad : current.trainingLoad,
    calories: patch.calories !== undefined ? patch.calories : current.calories,
    notes: patch.notes !== undefined ? patch.notes : current.notes,
    source: patch.source ?? current.source,
    externalKey: patch.externalKey !== undefined ? patch.externalKey : current.externalKey,
  };
  await db.prepare(`
    UPDATE activities SET
      date = @date, kind = @kind, name = @name, duration_min = @durationMin,
      distance_km = @distanceKm, pace_sec_per_km = @paceSecPerKm, avg_hr = @avgHr, max_hr = @maxHr,
      te_aerobic = @teAerobic, te_anaerobic = @teAnaerobic, training_load = @trainingLoad,
      calories = @calories, notes = @notes, source = @source, external_key = @externalKey, updated_at = @updatedAt
    WHERE id = @id
  `).run(activityParams(id, next, current.createdAt, nowIso()));
  return (await getActivity(db, id))!;
}

export async function deleteActivity(db: DB, id: string) {
  const result = await db.prepare("DELETE FROM activities WHERE id = ?").run(id);
  if (!result.changes) throw new RepoError("Activity not found", 404);
}

export type DailyPatch = Partial<Omit<DailyLog, "date" | "updatedAt">>;

export async function getDaily(db: DB, date: string): Promise<DailyLog | null> {
  const row = await db.prepare("SELECT * FROM daily_logs WHERE date = ?").get(date);
  return row ? dailyFromRow(row as Parameters<typeof dailyFromRow>[0]) : null;
}

export async function listDaily(db: DB): Promise<DailyLog[]> {
  const rows = await db.prepare("SELECT * FROM daily_logs ORDER BY date").all();
  return rows.map((row) => dailyFromRow(row as Parameters<typeof dailyFromRow>[0]));
}

export async function mergeDaily(db: DB, date: string, patch: DailyPatch): Promise<DailyLog> {
  const current = await getDaily(db, date);
  const next: DailyLog = {
    date,
    readiness: current?.readiness ?? null,
    hrv: current?.hrv ?? null,
    sleepHours: current?.sleepHours ?? null,
    sleepScore: current?.sleepScore ?? null,
    restingHr: current?.restingHr ?? null,
    acuteLoad: current?.acuteLoad ?? null,
    weightKg: current?.weightKg ?? null,
    bodyFatPct: current?.bodyFatPct ?? null,
    adherence: current?.adherence ?? null,
    coachNote: current?.coachNote ?? null,
    updatedAt: nowIso(),
    ...patch,
  };
  await db.prepare(`
    INSERT INTO daily_logs (
      date, readiness, hrv, sleep_hours, sleep_score, resting_hr, acute_load,
      weight_kg, body_fat_pct, adherence, coach_note, updated_at
    ) VALUES (
      @date, @readiness, @hrv, @sleepHours, @sleepScore, @restingHr, @acuteLoad,
      @weightKg, @bodyFatPct, @adherence, @coachNote, @updatedAt
    )
    ON CONFLICT(date) DO UPDATE SET
      readiness = excluded.readiness,
      hrv = excluded.hrv,
      sleep_hours = excluded.sleep_hours,
      sleep_score = excluded.sleep_score,
      resting_hr = excluded.resting_hr,
      acute_load = excluded.acute_load,
      weight_kg = excluded.weight_kg,
      body_fat_pct = excluded.body_fat_pct,
      adherence = excluded.adherence,
      coach_note = excluded.coach_note,
      updated_at = excluded.updated_at
  `).run(next);
  if (patch.weightKg != null || patch.bodyFatPct != null || patch.restingHr != null) {
    await upsertBody(db, {
      date,
      weightKg: patch.weightKg ?? null,
      bodyFatPct: patch.bodyFatPct ?? null,
      restingHr: patch.restingHr ?? null,
      waistCm: null,
      chestCm: null,
      hipsCm: null,
      armsCm: null,
      thighCm: null,
      note: "From the daily log",
      externalKey: `daily-body:${date}`,
    });
  }
  return (await getDaily(db, date))!;
}

export type FoodInput = {
  date: string;
  time: string;
  mealType: MealType;
  foods: string;
  portions?: string | null;
  kcal?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  confidence?: Confidence;
  note?: string | null;
  externalKey?: string | null;
  photoBase64?: string | null;
  photoMime?: string | null;
};

async function savePhoto(db: DB, base64: string, mime: string): Promise<string> {
  const bytes = Buffer.from(base64, "base64");
  if (!bytes.length) throw new RepoError("Photo was empty");
  if (bytes.length > 1_500_000) throw new RepoError("Photo must be under 1.5 MB");
  const id = randomUUID();
  await db.prepare("INSERT INTO photos (id, mime, bytes, created_at) VALUES (?, ?, ?, ?)").run(
    id,
    mime || "image/jpeg",
    bytes,
    nowIso(),
  );
  return id;
}

export async function getPhoto(db: DB, id: string): Promise<{ mime: string; bytes: Buffer } | null> {
  const row = await db.prepare("SELECT mime, bytes FROM photos WHERE id = ?").get(id) as
    | { mime: string; bytes: Buffer }
    | undefined;
  return row ?? null;
}

function foodParams(id: string, input: FoodInput, photoId: string | null, createdAt: string, updatedAt: string) {
  return {
    id,
    date: input.date,
    time: input.time,
    mealType: input.mealType,
    foods: input.foods,
    portions: input.portions ?? null,
    kcal: input.kcal ?? 0,
    proteinG: input.proteinG ?? 0,
    carbsG: input.carbsG ?? 0,
    fatG: input.fatG ?? 0,
    confidence: input.confidence ?? "medium",
    note: input.note ?? null,
    photoId,
    externalKey: input.externalKey ?? null,
    createdAt,
    updatedAt,
  };
}

export async function listFood(db: DB, date?: string): Promise<FoodLog[]> {
  const rows = date
    ? await db.prepare("SELECT * FROM food_logs WHERE date = ? ORDER BY time, created_at").all(date)
    : await db.prepare("SELECT * FROM food_logs ORDER BY date, time").all();
  return rows.map((row) => foodFromRow(row as Parameters<typeof foodFromRow>[0]));
}

export async function foodTotals(db: DB, date: string) {
  const row = await db
    .prepare(
      `SELECT
         COALESCE(SUM(kcal), 0) AS kcal,
         COALESCE(SUM(protein_g), 0) AS proteinG,
         COALESCE(SUM(carbs_g), 0) AS carbsG,
         COALESCE(SUM(fat_g), 0) AS fatG
       FROM food_logs WHERE date = ?`,
    )
    .get(date) as { kcal: number; proteinG: number; carbsG: number; fatG: number };
  return {
    kcal: Math.round(row.kcal),
    proteinG: Math.round(row.proteinG),
    carbsG: Math.round(row.carbsG),
    fatG: Math.round(row.fatG),
  };
}

export async function getFood(db: DB, id: string): Promise<FoodLog | null> {
  const row = await db.prepare("SELECT * FROM food_logs WHERE id = ?").get(id);
  return row ? foodFromRow(row as Parameters<typeof foodFromRow>[0]) : null;
}

export async function createFood(db: DB, input: FoodInput): Promise<FoodLog> {
  if (input.externalKey) {
    const existing = await db.prepare("SELECT id FROM food_logs WHERE external_key = ?").get(input.externalKey) as
      | { id: string }
      | undefined;
    if (existing) return await updateFood(db, existing.id, input);
  }
  const id = randomUUID();
  const stamp = nowIso();
  const photoId = input.photoBase64 ? await savePhoto(db, input.photoBase64, input.photoMime || "image/jpeg") : null;
  await db.prepare(`
    INSERT INTO food_logs (
      id, date, time, meal_type, foods, portions, kcal, protein_g, carbs_g, fat_g,
      confidence, note, photo_id, external_key, created_at, updated_at
    ) VALUES (
      @id, @date, @time, @mealType, @foods, @portions, @kcal, @proteinG, @carbsG, @fatG,
      @confidence, @note, @photoId, @externalKey, @createdAt, @updatedAt
    )
  `).run(foodParams(id, input, photoId, stamp, stamp));
  return (await getFood(db, id))!;
}

export async function updateFood(db: DB, id: string, patch: Partial<FoodInput>): Promise<FoodLog> {
  const current = await getFood(db, id);
  if (!current) throw new RepoError("Meal not found", 404);
  let photoId = current.photoId;
  if (patch.photoBase64 === null) photoId = null;
  if (patch.photoBase64) photoId = await savePhoto(db, patch.photoBase64, patch.photoMime || "image/jpeg");
  const next: FoodInput = {
    date: patch.date ?? current.date,
    time: patch.time ?? current.time,
    mealType: patch.mealType ?? current.mealType,
    foods: patch.foods ?? current.foods,
    portions: patch.portions !== undefined ? patch.portions : current.portions,
    kcal: patch.kcal ?? current.kcal,
    proteinG: patch.proteinG ?? current.proteinG,
    carbsG: patch.carbsG ?? current.carbsG,
    fatG: patch.fatG ?? current.fatG,
    confidence: patch.confidence ?? current.confidence,
    note: patch.note !== undefined ? patch.note : current.note,
    externalKey: patch.externalKey !== undefined ? patch.externalKey : current.externalKey,
  };
  await db.prepare(`
    UPDATE food_logs SET
      date = @date, time = @time, meal_type = @mealType, foods = @foods, portions = @portions,
      kcal = @kcal, protein_g = @proteinG, carbs_g = @carbsG, fat_g = @fatG,
      confidence = @confidence, note = @note, photo_id = @photoId, external_key = @externalKey,
      updated_at = @updatedAt
    WHERE id = @id
  `).run(foodParams(id, next, photoId, current.createdAt, nowIso()));
  return (await getFood(db, id))!;
}

export async function listArchivedFood(db: DB): Promise<(FoodLog & { deletedAt: string })[]> {
  const rows = await db.prepare("SELECT * FROM food_log_archive ORDER BY deleted_at DESC, date, time").all();
  return rows.map((row) => {
    const rec = row as Parameters<typeof foodFromRow>[0] & { deleted_at: string };
    return { ...foodFromRow(rec), deletedAt: rec.deleted_at };
  });
}

export async function deleteFood(db: DB, id: string) {
  const current = await getFood(db, id);
  if (!current) throw new RepoError("Meal not found", 404);
  await db.prepare(`
    INSERT OR REPLACE INTO food_log_archive (
      id, date, time, meal_type, foods, portions, kcal, protein_g, carbs_g, fat_g,
      confidence, note, photo_id, external_key, created_at, updated_at, deleted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    current.id,
    current.date,
    current.time,
    current.mealType,
    current.foods,
    current.portions,
    current.kcal,
    current.proteinG,
    current.carbsG,
    current.fatG,
    current.confidence,
    current.note,
    current.photoId,
    current.externalKey,
    current.createdAt,
    current.updatedAt,
    nowIso(),
  );
  const result = await db.prepare("DELETE FROM food_logs WHERE id = ?").run(id);
  if (!result.changes) throw new RepoError("Meal not found", 404);
}

export type BodyInput = {
  date: string;
  weightKg?: number | null;
  bodyFatPct?: number | null;
  waistCm?: number | null;
  chestCm?: number | null;
  hipsCm?: number | null;
  armsCm?: number | null;
  thighCm?: number | null;
  restingHr?: number | null;
  note?: string | null;
  externalKey?: string | null;
};

export async function listBody(db: DB): Promise<BodyMeasure[]> {
  const rows = await db.prepare("SELECT * FROM body_measures ORDER BY date, created_at").all();
  return rows.map((row) => bodyFromRow(row as Parameters<typeof bodyFromRow>[0]));
}

export async function getBody(db: DB, id: string): Promise<BodyMeasure | null> {
  const row = await db.prepare("SELECT * FROM body_measures WHERE id = ?").get(id);
  return row ? bodyFromRow(row as Parameters<typeof bodyFromRow>[0]) : null;
}

async function upsertBody(db: DB, input: BodyInput): Promise<BodyMeasure> {
  if (input.externalKey) {
    const existing = await db.prepare("SELECT * FROM body_measures WHERE external_key = ?").get(input.externalKey) as
      | { id: string; weight_kg: number | null; body_fat_pct: number | null; resting_hr: number | null; note: string | null }
      | undefined;
    if (existing) {
      return await updateBody(db, existing.id, {
        ...input,
        weightKg: input.weightKg ?? existing.weight_kg,
        bodyFatPct: input.bodyFatPct ?? existing.body_fat_pct,
        restingHr: input.restingHr ?? existing.resting_hr,
        note: input.note ?? existing.note,
      });
    }
  }
  return await createBody(db, input);
}

export async function createBody(db: DB, input: BodyInput): Promise<BodyMeasure> {
  if (input.externalKey) {
    const existing = await db.prepare("SELECT id FROM body_measures WHERE external_key = ?").get(input.externalKey) as
      | { id: string }
      | undefined;
    if (existing) return await updateBody(db, existing.id, input);
  }
  const id = randomUUID();
  await db.prepare(`
    INSERT INTO body_measures (
      id, date, weight_kg, body_fat_pct, waist_cm, chest_cm, hips_cm, arms_cm, thigh_cm,
      resting_hr, note, external_key, created_at
    ) VALUES (
      @id, @date, @weightKg, @bodyFatPct, @waistCm, @chestCm, @hipsCm, @armsCm, @thighCm,
      @restingHr, @note, @externalKey, @createdAt
    )
  `).run({
    id,
    date: input.date,
    weightKg: input.weightKg ?? null,
    bodyFatPct: input.bodyFatPct ?? null,
    waistCm: input.waistCm ?? null,
    chestCm: input.chestCm ?? null,
    hipsCm: input.hipsCm ?? null,
    armsCm: input.armsCm ?? null,
    thighCm: input.thighCm ?? null,
    restingHr: input.restingHr ?? null,
    note: input.note ?? null,
    externalKey: input.externalKey ?? null,
    createdAt: nowIso(),
  });
  return (await getBody(db, id))!;
}

export async function updateBody(db: DB, id: string, patch: Partial<BodyInput>): Promise<BodyMeasure> {
  const current = await getBody(db, id);
  if (!current) throw new RepoError("Measure not found", 404);
  const next = {
    id,
    date: patch.date ?? current.date,
    weightKg: patch.weightKg !== undefined ? patch.weightKg : current.weightKg,
    bodyFatPct: patch.bodyFatPct !== undefined ? patch.bodyFatPct : current.bodyFatPct,
    waistCm: patch.waistCm !== undefined ? patch.waistCm : current.waistCm,
    chestCm: patch.chestCm !== undefined ? patch.chestCm : current.chestCm,
    hipsCm: patch.hipsCm !== undefined ? patch.hipsCm : current.hipsCm,
    armsCm: patch.armsCm !== undefined ? patch.armsCm : current.armsCm,
    thighCm: patch.thighCm !== undefined ? patch.thighCm : current.thighCm,
    restingHr: patch.restingHr !== undefined ? patch.restingHr : current.restingHr,
    note: patch.note !== undefined ? patch.note : current.note,
    externalKey: patch.externalKey !== undefined ? patch.externalKey : current.externalKey,
  };
  await db.prepare(`
    UPDATE body_measures SET
      date = @date, weight_kg = @weightKg, body_fat_pct = @bodyFatPct, waist_cm = @waistCm,
      chest_cm = @chestCm, hips_cm = @hipsCm, arms_cm = @armsCm, thigh_cm = @thighCm,
      resting_hr = @restingHr, note = @note, external_key = @externalKey
    WHERE id = @id
  `).run(next);
  return (await getBody(db, id))!;
}

export async function deleteBody(db: DB, id: string) {
  const result = await db.prepare("DELETE FROM body_measures WHERE id = ?").run(id);
  if (!result.changes) throw new RepoError("Measure not found", 404);
}

export async function listBenchmarks(db: DB): Promise<Benchmark[]> {
  const rows = await db.prepare("SELECT * FROM benchmarks ORDER BY group_name, sort_order").all();
  return rows.map((row) =>
    benchmarkFromRow(row as Parameters<typeof benchmarkFromRow>[0]),
  );
}

export async function progressReport(db: DB, today: string) {
  return buildProgress({
    today,
    plan: await listPlan(db),
    activities: await listActivities(db),
    daily: await listDaily(db),
    body: await listBody(db),
    food: await listFood(db),
  });
}

function weekFor(date: string, explicit?: number): number {
  if (explicit != null) return explicit;
  if (date < PLAN_START) return 0;
  return Math.floor(daysBetween(PLAN_START, date) / 7) + 1;
}

async function insertImportedPlanDay(db: DB, day: ImportedPlan, patch: PlanPatch) {
  const sessionType = patch.sessionType ?? "rest";
  const dayType = patch.dayType ?? dayTypeFor(day.date, sessionType);
  const macros = macrosFor(dayType);
  const row: PlanDay = {
    date: day.date,
    week: weekFor(day.date, day.week),
    weekday: weekdayName(day.date),
    sessionType,
    title: patch.title || "History",
    detail: patch.detail || "",
    km: patch.km ?? null,
    targetHr: patch.targetHr ?? null,
    durationMin: patch.durationMin ?? null,
    startTime: patch.startTime ?? "",
    kcal: patch.kcal ?? macros.kcal,
    carbsG: patch.carbsG ?? macros.carbsG,
    carbsMin: patch.carbsMin ?? macros.carbsMin,
    carbsMax: patch.carbsMax ?? macros.carbsMax,
    proteinG: patch.proteinG ?? macros.proteinG,
    fatG: patch.fatG ?? macros.fatG,
    fuelling: patch.fuelling || "",
    dayType,
    status: patch.status ?? "planned",
    swapNote: null,
    edited: true,
  };
  await db.prepare(`
    INSERT INTO plan_days (
      date, week, weekday, session_type, title, detail, km, target_hr, duration_min,
      start_time, kcal, carbs_g, carbs_min, carbs_max, protein_g, fat_g, fuelling,
      day_type, status, swap_note, edited
    ) VALUES (
      @date, @week, @weekday, @sessionType, @title, @detail, @km, @targetHr, @durationMin,
      @startTime, @kcal, @carbsG, @carbsMin, @carbsMax, @proteinG, @fatG, @fuelling,
      @dayType, @status, @swapNote, 1
    )
  `).run(row);
}

async function saveImportedBody(db: DB, measure: BodyInput) {
  const rows = await db.prepare("SELECT id FROM body_measures WHERE date = ? ORDER BY created_at").all(measure.date) as {
    id: string;
  }[];
  if (!rows.length) {
    await createBody(db, measure);
    return;
  }
  await updateBody(db, rows[0].id, measure);
  for (const extra of rows.slice(1)) {
    await db.prepare("DELETE FROM body_measures WHERE id = ?").run(extra.id);
  }
}

export type ImportResult = {
  plan: number;
  activities: number;
  daily: number;
  food: number;
  body: number;
  benchmarks: number;
};

export async function applyImport(db: DB, bundle: ImportBundle): Promise<ImportResult> {
  await db.transaction(async () => {
    for (const day of bundle.plan) {
      const patch: PlanPatch = {};
      if (day.sessionType) patch.sessionType = day.sessionType as SessionType;
      if (day.title) patch.title = day.title;
      if (day.detail) patch.detail = day.detail;
      if ("km" in day) patch.km = day.km ?? null;
      if ("targetHr" in day) patch.targetHr = day.targetHr ?? null;
      if ("durationMin" in day) patch.durationMin = day.durationMin ?? null;
      if ("startTime" in day) patch.startTime = day.startTime ?? "";
      if (day.fuelling) patch.fuelling = day.fuelling;
      if (day.dayType) patch.dayType = day.dayType as DayType;
      if (day.status) patch.status = day.status as PlanStatus;
      if (day.kcal != null) patch.kcal = day.kcal;
      if (day.carbsG != null) patch.carbsG = day.carbsG;
      if (day.carbsMin != null) patch.carbsMin = day.carbsMin;
      if (day.carbsMax != null) patch.carbsMax = day.carbsMax;
      if (day.proteinG != null) patch.proteinG = day.proteinG;
      if (day.fatG != null) patch.fatG = day.fatG;
      if (Object.keys(patch).length) {
        const exists = await getPlanDay(db, day.date);
        if (exists) await updatePlanDay(db, day.date, patch);
        else await insertImportedPlanDay(db, day, patch);
      }
    }
    for (const activity of bundle.activities) {
      await createActivity(db, activity);
    }
    for (const daily of bundle.daily) {
      const { date, ...patch } = daily;
      await mergeDaily(db, date, patch);
    }
    for (const food of bundle.food) await createFood(db, food);
    for (const measure of bundle.body) {
      await saveImportedBody(db, measure);
    }
    for (const bench of bundle.benchmarks) {
      await db.prepare(`
        INSERT INTO benchmarks (key, label, value, group_name, sort_order)
        VALUES (@key, @label, @value, 'Imported', 50)
        ON CONFLICT(key) DO UPDATE SET label = excluded.label, value = excluded.value
      `).run(bench);
    }
  });
  return {
    plan: bundle.plan.length,
    activities: bundle.activities.length,
    daily: bundle.daily.length,
    food: bundle.food.length,
    body: bundle.body.length,
    benchmarks: bundle.benchmarks.length,
  };
}
