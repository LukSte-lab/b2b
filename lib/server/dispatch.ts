import { listChecks } from "../checks-store";
import { isIsoDate, daysBetween, dubaiToday } from "../dates";
import { toCsv } from "../csv";
import { parsePace } from "../format";
import {
  applyImport,
  createActivity,
  createBody,
  createFood,
  deleteActivity,
  deleteBody,
  deleteFood,
  foodTotals,
  getDaily,
  getPhoto,
  getPlanDay,
  getProfile,
  listActivities,
  listBenchmarks,
  listBody,
  listDaily,
  listFood,
  listPlan,
  mergeDaily,
  progressReport,
  RepoError,
  swapPlanDays,
  updateActivity,
  updateBody,
  updateFood,
  updatePlanDay,
  type ActivityInput,
  type BodyInput,
  type DailyPatch,
  type FoodInput,
  type PlanPatch,
} from "../repo";
import {
  bundleFromSheetExport,
  csvDataset,
  isSheetExport,
  type ImportBundle,
} from "../sheet-import";
import type { DB } from "../db";
import {
  ACTIVITY_KINDS,
  CONFIDENCE,
  DAY_TYPES,
  MEAL_TYPES,
  PLAN_STATUSES,
  SESSION_TYPES,
  type Confidence,
  type DayType,
  type MealType,
  type PlanStatus,
} from "../types";

export type DispatchResult =
  | { kind: "json"; status: number; body: unknown }
  | { kind: "raw"; status: number; body: Buffer | string; contentType: string; filename?: string };

function fail(message: string, status = 400): DispatchResult {
  return { kind: "json", status, body: { error: message } };
}

function ok(body: unknown, status = 200): DispatchResult {
  return { kind: "json", status, body };
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new RepoError("Expected a JSON object");
  }
  return value as Record<string, unknown>;
}

function dateOf(value: unknown, label = "date"): string {
  if (typeof value !== "string" || !isIsoDate(value)) {
    throw new RepoError(`${label} must be YYYY-MM-DD`);
  }
  return value;
}

function optNum(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) throw new RepoError("Expected a number");
  return n;
}

function optStr(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return String(value);
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw new RepoError(`${label} must be one of ${allowed.join(", ")}`);
  }
  return value as T;
}

function activityInput(body: Record<string, unknown>, partial: boolean): ActivityInput {
  const input: Partial<ActivityInput> = {};
  if (typeof body.date === "string") input.date = dateOf(body.date);
  if (typeof body.kind === "string") input.kind = oneOf(body.kind, ACTIVITY_KINDS, "kind");
  if (typeof body.name === "string") input.name = body.name.trim();
  if (!partial) {
    if (!input.date) throw new RepoError("date is required");
    if (!input.name) throw new RepoError("name is required");
    if (!input.kind) throw new RepoError("kind is required");
  }
  if (body.durationMin !== undefined) input.durationMin = optNum(body.durationMin) ?? null;
  if (body.distanceKm !== undefined) input.distanceKm = optNum(body.distanceKm) ?? null;
  if (body.paceSecPerKm !== undefined) input.paceSecPerKm = optNum(body.paceSecPerKm) ?? null;
  if (body.pace !== undefined) input.paceSecPerKm = body.pace ? parsePace(String(body.pace)) : null;
  if (body.avgHr !== undefined) input.avgHr = optNum(body.avgHr) ?? null;
  if (body.maxHr !== undefined) input.maxHr = optNum(body.maxHr) ?? null;
  if (body.trainingEffectAerobic !== undefined) input.trainingEffectAerobic = optNum(body.trainingEffectAerobic) ?? null;
  if (body.trainingEffectAnaerobic !== undefined) input.trainingEffectAnaerobic = optNum(body.trainingEffectAnaerobic) ?? null;
  if (body.trainingLoad !== undefined) input.trainingLoad = optNum(body.trainingLoad) ?? null;
  if (body.notes !== undefined) input.notes = optStr(body.notes) ?? null;
  if (typeof body.source === "string") input.source = body.source;
  if (body.externalKey !== undefined) input.externalKey = optStr(body.externalKey) ?? null;
  return input as ActivityInput;
}

function foodInput(body: Record<string, unknown>): FoodInput {
  return {
    date: dateOf(body.date),
    time: typeof body.time === "string" && body.time ? body.time : "08:00",
    mealType: oneOf(body.mealType ?? "breakfast", MEAL_TYPES, "mealType"),
    foods: typeof body.foods === "string" ? body.foods.trim() : "",
    portions: optStr(body.portions) ?? null,
    kcal: optNum(body.kcal) ?? 0,
    proteinG: optNum(body.proteinG) ?? 0,
    carbsG: optNum(body.carbsG) ?? 0,
    fatG: optNum(body.fatG) ?? 0,
    confidence: body.confidence ? oneOf(body.confidence, CONFIDENCE, "confidence") : "medium",
    note: optStr(body.note) ?? null,
    externalKey: optStr(body.externalKey) ?? null,
    photoBase64: typeof body.photoBase64 === "string" ? body.photoBase64 : body.photoBase64 === null ? null : undefined,
    photoMime: typeof body.photoMime === "string" ? body.photoMime : undefined,
  };
}

function bodyInput(body: Record<string, unknown>): BodyInput {
  const input: BodyInput = { date: dateOf(body.date) };
  if (body.weightKg !== undefined) input.weightKg = optNum(body.weightKg);
  if (body.bodyFatPct !== undefined) input.bodyFatPct = optNum(body.bodyFatPct);
  if (body.waistCm !== undefined) input.waistCm = optNum(body.waistCm);
  if (body.chestCm !== undefined) input.chestCm = optNum(body.chestCm);
  if (body.hipsCm !== undefined) input.hipsCm = optNum(body.hipsCm);
  if (body.armsCm !== undefined) input.armsCm = optNum(body.armsCm);
  if (body.thighCm !== undefined) input.thighCm = optNum(body.thighCm);
  if (body.restingHr !== undefined) input.restingHr = optNum(body.restingHr);
  if (body.note !== undefined) input.note = optStr(body.note) ?? null;
  if (body.externalKey !== undefined) input.externalKey = optStr(body.externalKey) ?? null;
  return input;
}

function dailyPatch(body: Record<string, unknown>): DailyPatch {
  const patch: DailyPatch = {};
  const map: [keyof DailyPatch, string][] = [
    ["readiness", "readiness"],
    ["hrv", "hrv"],
    ["sleepHours", "sleepHours"],
    ["sleepScore", "sleepScore"],
    ["restingHr", "restingHr"],
    ["acuteLoad", "acuteLoad"],
    ["weightKg", "weightKg"],
    ["bodyFatPct", "bodyFatPct"],
    ["coachNote", "coachNote"],
    ["adherence", "adherence"],
  ];
  for (const [field, key] of map) {
    if (body[key] === undefined) continue;
    if (field === "coachNote" || field === "adherence") {
      (patch as Record<string, unknown>)[field] = optStr(body[key]);
    } else {
      (patch as Record<string, unknown>)[field] = optNum(body[key]);
    }
  }
  return patch;
}

function planPatch(body: Record<string, unknown>): PlanPatch {
  const patch: PlanPatch = {};
  if (typeof body.sessionType === "string") patch.sessionType = oneOf(body.sessionType, SESSION_TYPES, "sessionType");
  if (typeof body.title === "string") patch.title = body.title;
  if (typeof body.detail === "string") patch.detail = body.detail;
  if (body.km !== undefined) patch.km = optNum(body.km) ?? null;
  if (body.targetHr !== undefined) patch.targetHr = optStr(body.targetHr) ?? null;
  if (body.durationMin !== undefined) patch.durationMin = optNum(body.durationMin) ?? null;
  if (typeof body.startTime === "string") patch.startTime = body.startTime;
  if (typeof body.fuelling === "string") patch.fuelling = body.fuelling;
  if (typeof body.dayType === "string") patch.dayType = oneOf(body.dayType, DAY_TYPES, "dayType") as DayType;
  if (typeof body.status === "string") patch.status = oneOf(body.status, PLAN_STATUSES, "status") as PlanStatus;
  if (body.swapNote !== undefined) patch.swapNote = optStr(body.swapNote) ?? null;
  return patch;
}

function directBundle(body: Record<string, unknown>): ImportBundle | null {
  const keys = ["activities", "daily", "dailyLogs", "food", "body", "plan", "benchmarks"];
  if (!keys.some((key) => key in body)) return null;
  const daily = (body.daily ?? body.dailyLogs) as ImportBundle["daily"] | undefined;
  return {
    plan: Array.isArray(body.plan) ? (body.plan as ImportBundle["plan"]) : [],
    activities: Array.isArray(body.activities) ? (body.activities as ImportBundle["activities"]) : [],
    daily: Array.isArray(daily) ? daily : [],
    food: Array.isArray(body.food) ? (body.food as ImportBundle["food"]) : [],
    body: Array.isArray(body.body) ? (body.body as ImportBundle["body"]) : [],
    benchmarks: Array.isArray(body.benchmarks) ? (body.benchmarks as ImportBundle["benchmarks"]) : [],
  };
}

async function todayPayload(db: DB, date: string) {
  const plan = await getPlanDay(db, date);
  if (!plan) throw new RepoError("That date is outside the plan", 404);
  const profile = await getProfile(db);
  const today = dubaiToday();
  return {
    today,
    date,
    countdownDays: daysBetween(date, profile.raceDate),
    profile,
    plan,
    logged: await foodTotals(db, date),
    foods: await listFood(db, date),
    activities: await listActivities(db, date, date),
    daily: await getDaily(db, date),
    checks: (await listChecks(db)).filter((c) => c.date === date),
  };
}

async function exportCsv(db: DB, dataset: string): Promise<DispatchResult> {
  if (dataset === "plan") {
    const rows = (await listPlan(db)).map((day) => [
      day.date, day.week, day.weekday, day.sessionType, day.title, day.detail, day.km, day.targetHr,
      day.durationMin, day.startTime, day.kcal, day.carbsG, day.carbsMin, day.carbsMax, day.proteinG,
      day.fatG, day.dayType, day.fuelling, day.status, day.swapNote,
    ]);
    return {
      kind: "raw",
      status: 200,
      contentType: "text/csv; charset=utf-8",
      filename: "plan.csv",
      body: toCsv(
        ["date", "week", "weekday", "sessionType", "title", "detail", "km", "targetHr", "durationMin", "startTime", "kcal", "carbsG", "carbsMin", "carbsMax", "proteinG", "fatG", "dayType", "fuelling", "status", "swapNote"],
        rows,
      ),
    };
  }
  if (dataset === "activities") {
    const rows = (await listActivities(db)).map((item) => [
      item.date, item.kind, item.name, item.durationMin, item.distanceKm, item.paceSecPerKm, item.avgHr,
      item.maxHr, item.trainingEffectAerobic, item.trainingEffectAnaerobic, item.trainingLoad, item.notes, item.source, item.externalKey,
    ]);
    return {
      kind: "raw",
      status: 200,
      contentType: "text/csv; charset=utf-8",
      filename: "activities.csv",
      body: toCsv(
        ["date", "kind", "name", "durationMin", "distanceKm", "paceSecPerKm", "avgHr", "maxHr", "trainingEffectAerobic", "trainingEffectAnaerobic", "trainingLoad", "notes", "source", "externalKey"],
        rows,
      ),
    };
  }
  if (dataset === "daily") {
    const rows = (await listDaily(db)).map((item) => [
      item.date, item.readiness, item.hrv, item.sleepHours, item.sleepScore, item.restingHr, item.acuteLoad,
      item.weightKg, item.bodyFatPct, item.adherence, item.coachNote,
    ]);
    return {
      kind: "raw",
      status: 200,
      contentType: "text/csv; charset=utf-8",
      filename: "daily.csv",
      body: toCsv(
        ["date", "readiness", "hrv", "sleepHours", "sleepScore", "restingHr", "acuteLoad", "weightKg", "bodyFatPct", "adherence", "coachNote"],
        rows,
      ),
    };
  }
  if (dataset === "food") {
    const rows = (await listFood(db)).map((item) => [
      item.date, item.time, item.mealType, item.foods, item.portions, item.kcal, item.proteinG, item.carbsG, item.fatG, item.confidence, item.note,
    ]);
    return {
      kind: "raw",
      status: 200,
      contentType: "text/csv; charset=utf-8",
      filename: "food.csv",
      body: toCsv(
        ["date", "time", "mealType", "foods", "portions", "kcal", "proteinG", "carbsG", "fatG", "confidence", "note"],
        rows,
      ),
    };
  }
  if (dataset === "body") {
    const rows = (await listBody(db)).map((item) => [
      item.date, item.weightKg, item.bodyFatPct, item.waistCm, item.chestCm, item.hipsCm, item.armsCm, item.thighCm, item.restingHr, item.note,
    ]);
    return {
      kind: "raw",
      status: 200,
      contentType: "text/csv; charset=utf-8",
      filename: "body.csv",
      body: toCsv(
        ["date", "weightKg", "bodyFatPct", "waistCm", "chestCm", "hipsCm", "armsCm", "thighCm", "restingHr", "note"],
        rows,
      ),
    };
  }
  throw new RepoError("dataset must be plan, activities, daily, food, or body");
}

export async function dispatch(db: DB, method: string, parts: string[], payload: unknown, url: URL): Promise<DispatchResult> {
  try {
    const [root, id] = parts;
    if (method === "GET" && root === "health") return ok({ ok: true });
    if (method === "GET" && root === "profile") return ok(await getProfile(db));
    if (method === "GET" && root === "benchmarks") return ok({ benchmarks: await listBenchmarks(db) });
    if (method === "GET" && root === "today") {
      const requested = url.searchParams.get("date");
      const date = requested ? dateOf(requested) : dubaiToday();
      return ok(await todayPayload(db, date));
    }
    if (method === "GET" && root === "plan" && !id) {
      const profile = await getProfile(db);
      const today = dubaiToday();
      const days = await listPlan(db);
      const weeks = [];
      const weekNumbers = [...new Set(days.map((day) => day.week))].sort((a, b) => a - b);
      for (const week of weekNumbers) {
        const slice = days.filter((day) => day.week === week);
        if (!slice.length) continue;
        weeks.push({ week, start: slice[0].date, end: slice[slice.length - 1].date, days: slice });
      }
      return ok({
        today,
        countdownDays: daysBetween(today, profile.raceDate),
        raceDate: profile.raceDate,
        profile,
        weeks,
        checks: await listChecks(db),
      });
    }
    if (method === "PATCH" && root === "plan" && id) {
      return ok(await updatePlanDay(db, dateOf(id, "date"), planPatch(asRecord(payload))));
    }
    if (method === "POST" && root === "plan" && id === "swap") {
      const body = asRecord(payload);
      return ok({ days: await swapPlanDays(db, dateOf(body.a), dateOf(body.b)) });
    }
    if (root === "activities" && !id && method === "GET") {
      return ok({
        activities: await listActivities(db, url.searchParams.get("from") || undefined, url.searchParams.get("to") || undefined),
      });
    }
    if (root === "activities" && !id && method === "POST") {
      return ok(await createActivity(db, activityInput(asRecord(payload), false)), 201);
    }
    if (root === "activities" && id && method === "PATCH") {
      return ok(await updateActivity(db, id, activityInput(asRecord(payload), true)));
    }
    if (root === "activities" && id && method === "DELETE") {
      await deleteActivity(db, id);
      return ok({ ok: true });
    }
    if (root === "daily" && method === "GET") {
      const date = url.searchParams.get("date");
      if (date) return ok(await getDaily(db, dateOf(date)));
      return ok({ daily: await listDaily(db) });
    }
    if (root === "daily" && id && (method === "PUT" || method === "PATCH")) {
      return ok(await mergeDaily(db, dateOf(id, "date"), dailyPatch(asRecord(payload))));
    }
    if (root === "food" && !id && method === "GET") {
      const date = url.searchParams.get("date");
      const day = date ? dateOf(date) : dubaiToday();
      const plan = await getPlanDay(db, day);
      return ok({ date: day, foods: await listFood(db, day), logged: await foodTotals(db, day), plan });
    }
    if (root === "food" && !id && method === "POST") {
      const input = foodInput(asRecord(payload));
      if (!input.foods) throw new RepoError("foods is required");
      return ok(await createFood(db, input), 201);
    }
    if (root === "food" && id && method === "PATCH") {
      const body = asRecord(payload);
      const patch: Partial<FoodInput> = {};
      if (typeof body.date === "string") patch.date = dateOf(body.date);
      if (typeof body.time === "string") patch.time = body.time;
      if (typeof body.mealType === "string") patch.mealType = oneOf(body.mealType, MEAL_TYPES, "mealType") as MealType;
      if (typeof body.foods === "string") patch.foods = body.foods;
      if (body.portions !== undefined) patch.portions = optStr(body.portions) ?? null;
      if (body.kcal !== undefined) patch.kcal = optNum(body.kcal) ?? 0;
      if (body.proteinG !== undefined) patch.proteinG = optNum(body.proteinG) ?? 0;
      if (body.carbsG !== undefined) patch.carbsG = optNum(body.carbsG) ?? 0;
      if (body.fatG !== undefined) patch.fatG = optNum(body.fatG) ?? 0;
      if (typeof body.confidence === "string") patch.confidence = oneOf(body.confidence, CONFIDENCE, "confidence") as Confidence;
      if (body.note !== undefined) patch.note = optStr(body.note) ?? null;
      if (typeof body.photoBase64 === "string" || body.photoBase64 === null) patch.photoBase64 = body.photoBase64 as string | null;
      if (typeof body.photoMime === "string") patch.photoMime = body.photoMime;
      return ok(await updateFood(db, id, patch));
    }
    if (root === "food" && id && method === "DELETE") {
      await deleteFood(db, id);
      return ok({ ok: true });
    }
    if (root === "media" && id && method === "GET") {
      const photo = await getPhoto(db, id);
      if (!photo) return fail("Photo not found", 404);
      return { kind: "raw", status: 200, body: photo.bytes, contentType: photo.mime };
    }
    if (root === "body" && !id && method === "GET") return ok({ measures: await listBody(db), profile: await getProfile(db) });
    if (root === "body" && !id && method === "POST") return ok(await createBody(db, bodyInput(asRecord(payload))), 201);
    if (root === "body" && id && method === "PATCH") {
      const body = asRecord(payload);
      const currentDate = body.date ? dateOf(body.date) : await getBodyDate(db, id);
      return ok(await updateBody(db, id, { ...bodyInput({ ...body, date: currentDate }), date: currentDate }));
    }
    if (root === "body" && id && method === "DELETE") {
      await deleteBody(db, id);
      return ok({ ok: true });
    }
    if (root === "progress" && method === "GET") {
      const today = url.searchParams.get("today") || dubaiToday();
      return ok(await progressReport(db, dateOf(today)));
    }
    if (root === "export" && method === "GET") {
      const dataset = url.searchParams.get("dataset") || "plan";
      const format = url.searchParams.get("format") || "csv";
      if (format === "json" || dataset === "all") {
        return ok({
          profile: await getProfile(db),
          plan: await listPlan(db),
          activities: await listActivities(db),
          daily: await listDaily(db),
          food: await listFood(db),
          body: await listBody(db),
          benchmarks: await listBenchmarks(db),
        });
      }
      return await exportCsv(db, dataset);
    }
    if (root === "import" && method === "POST") {
      const body = payload;
      if (isSheetExport(body)) {
        const bundle = bundleFromSheetExport(body);
        if (!bundle) throw new RepoError("Could not read that sheet export");
        return ok(await applyImport(db, bundle));
      }
      const record = asRecord(body);
      if (typeof record.csv === "string" && typeof record.dataset === "string") {
        return ok(await applyImport(db, csvDataset(record.dataset, record.csv)));
      }
      const direct = directBundle(record);
      if (!direct) throw new RepoError("Import JSON needs activities, daily, food, body, plan, or a sheet export");
      return ok(await applyImport(db, direct));
    }
    return fail("Not found", 404);
  } catch (error) {
    if (error instanceof RepoError) return fail(error.message, error.status);
    if (error instanceof SyntaxError) return fail("Invalid JSON");
    const message = error instanceof Error ? error.message : "Server error";
    return fail(message, 500);
  }
}

async function getBodyDate(db: DB, id: string): Promise<string> {
  const found = (await listBody(db)).find((row) => row.id === id);
  if (!found) throw new RepoError("Measure not found", 404);
  return found.date;
}
