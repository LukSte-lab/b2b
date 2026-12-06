import path from "path";
import { ATHLETE } from "./athlete";
import { onWorkers } from "./runtime";
import { fromD1, type D1Like, type Sql } from "./sql";
import { benchmarkSeed } from "./benchmarks";
import { buildPlan } from "./plan";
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
  SessionType,
} from "./types";

export type DB = Sql;

/** Synchronous better-sqlite3 surface used only while opening a Node database. */
export interface RawDb {
  prepare(sql: string): {
    get(...args: unknown[]): unknown;
    all(...args: unknown[]): unknown[];
    run(...args: unknown[]): { changes: number };
  };
  exec(sql: string): void;
  pragma(source: string): unknown;
  transaction<T>(fn: () => T): () => T;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS plan_days (
  date TEXT PRIMARY KEY,
  week INTEGER NOT NULL,
  weekday TEXT NOT NULL,
  session_type TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  km REAL,
  target_hr TEXT,
  duration_min REAL,
  start_time TEXT NOT NULL,
  kcal INTEGER NOT NULL,
  carbs_g INTEGER NOT NULL,
  carbs_min INTEGER NOT NULL,
  carbs_max INTEGER NOT NULL,
  protein_g INTEGER NOT NULL,
  fat_g INTEGER NOT NULL,
  fuelling TEXT NOT NULL,
  day_type TEXT NOT NULL,
  status TEXT NOT NULL,
  swap_note TEXT,
  edited INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS activities (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  duration_min REAL,
  distance_km REAL,
  pace_sec_per_km REAL,
  avg_hr INTEGER,
  max_hr INTEGER,
  te_aerobic REAL,
  te_anaerobic REAL,
  training_load REAL,
  calories REAL,
  notes TEXT,
  source TEXT NOT NULL,
  external_key TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS daily_logs (
  date TEXT PRIMARY KEY,
  readiness INTEGER,
  hrv REAL,
  sleep_hours REAL,
  sleep_score INTEGER,
  resting_hr INTEGER,
  acute_load REAL,
  weight_kg REAL,
  body_fat_pct REAL,
  adherence TEXT,
  coach_note TEXT,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS food_logs (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  meal_type TEXT NOT NULL,
  foods TEXT NOT NULL,
  portions TEXT,
  kcal REAL NOT NULL,
  protein_g REAL NOT NULL,
  carbs_g REAL NOT NULL,
  fat_g REAL NOT NULL,
  confidence TEXT NOT NULL,
  note TEXT,
  photo_id TEXT,
  external_key TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS body_measures (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  weight_kg REAL,
  body_fat_pct REAL,
  waist_cm REAL,
  chest_cm REAL,
  hips_cm REAL,
  arms_cm REAL,
  thigh_cm REAL,
  resting_hr INTEGER,
  note TEXT,
  external_key TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  bytes BLOB NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS benchmarks (
  key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  value TEXT NOT NULL,
  group_name TEXT NOT NULL,
  sort_order INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS activities_date ON activities(date);
CREATE INDEX IF NOT EXISTS food_date ON food_logs(date);
CREATE INDEX IF NOT EXISTS body_date ON body_measures(date);
CREATE UNIQUE INDEX IF NOT EXISTS activities_ext ON activities(external_key);
CREATE UNIQUE INDEX IF NOT EXISTS food_ext ON food_logs(external_key);
CREATE UNIQUE INDEX IF NOT EXISTS body_ext ON body_measures(external_key);
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
-- Verdicts from comparing synced activities with the plan, per source (garmin | lyfta).
CREATE TABLE IF NOT EXISTS plan_checks (
  date TEXT NOT NULL,
  source TEXT NOT NULL,
  verdict TEXT NOT NULL,
  reason TEXT NOT NULL,
  suggestion TEXT,
  suggestion_kind TEXT,
  suggestion_target TEXT,
  suggestion_state TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (date, source)
);

-- Lyfta workouts (gym only). One row per Lyfta workout.
CREATE TABLE IF NOT EXISTS lyfta_workouts (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  title TEXT NOT NULL,
  exercises_json TEXT NOT NULL,
  volume REAL,
  sets INTEGER,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS lyfta_date ON lyfta_workouts(date);

-- Status for Lyfta sync and Google Sheet write-back (id = 'lyfta' | 'sheet').
CREATE TABLE IF NOT EXISTS integration_status (
  id TEXT PRIMARY KEY,
  last_attempt_at TEXT,
  last_success_at TEXT,
  last_error TEXT,
  summary TEXT
);

-- Hard-deleted meals are copied here first so they can be restored.
CREATE TABLE IF NOT EXISTS food_log_archive (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  meal_type TEXT NOT NULL,
  foods TEXT NOT NULL,
  portions TEXT,
  kcal REAL NOT NULL,
  protein_g REAL NOT NULL,
  carbs_g REAL NOT NULL,
  fat_g REAL NOT NULL,
  confidence TEXT NOT NULL,
  note TEXT,
  photo_id TEXT,
  external_key TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS food_archive_date ON food_log_archive(date);
`;

export type PlanRow = {
  date: string;
  week: number;
  weekday: string;
  session_type: SessionType;
  title: string;
  detail: string;
  km: number | null;
  target_hr: string | null;
  duration_min: number | null;
  start_time: string;
  kcal: number;
  carbs_g: number;
  carbs_min: number;
  carbs_max: number;
  protein_g: number;
  fat_g: number;
  fuelling: string;
  day_type: DayType;
  status: PlanStatus;
  swap_note: string | null;
  edited: number;
};

export function planFromRow(row: PlanRow): PlanDay {
  return {
    date: row.date,
    week: row.week,
    weekday: row.weekday,
    sessionType: row.session_type,
    title: row.title,
    detail: row.detail,
    km: row.km,
    targetHr: row.target_hr,
    durationMin: row.duration_min,
    startTime: row.start_time,
    kcal: row.kcal,
    carbsG: row.carbs_g,
    carbsMin: row.carbs_min,
    carbsMax: row.carbs_max,
    proteinG: row.protein_g,
    fatG: row.fat_g,
    fuelling: row.fuelling,
    dayType: row.day_type,
    status: row.status,
    swapNote: row.swap_note,
    edited: Boolean(row.edited),
  };
}

type ActivityRow = {
  id: string;
  date: string;
  kind: ActivityKind;
  name: string;
  duration_min: number | null;
  distance_km: number | null;
  pace_sec_per_km: number | null;
  avg_hr: number | null;
  max_hr: number | null;
  te_aerobic: number | null;
  te_anaerobic: number | null;
  training_load: number | null;
  calories: number | null;
  notes: string | null;
  source: string;
  external_key: string | null;
  created_at: string;
  updated_at: string;
};

export function activityFromRow(row: ActivityRow): Activity {
  return {
    id: row.id,
    date: row.date,
    kind: row.kind,
    name: row.name,
    durationMin: row.duration_min,
    distanceKm: row.distance_km,
    paceSecPerKm: row.pace_sec_per_km,
    avgHr: row.avg_hr,
    maxHr: row.max_hr,
    trainingEffectAerobic: row.te_aerobic,
    trainingEffectAnaerobic: row.te_anaerobic,
    trainingLoad: row.training_load,
    calories: row.calories ?? null,
    notes: row.notes,
    source: row.source,
    externalKey: row.external_key,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

type DailyRow = {
  date: string;
  readiness: number | null;
  hrv: number | null;
  sleep_hours: number | null;
  sleep_score: number | null;
  resting_hr: number | null;
  acute_load: number | null;
  weight_kg: number | null;
  body_fat_pct: number | null;
  adherence: string | null;
  coach_note: string | null;
  updated_at: string;
};

export function dailyFromRow(row: DailyRow): DailyLog {
  return {
    date: row.date,
    readiness: row.readiness,
    hrv: row.hrv,
    sleepHours: row.sleep_hours,
    sleepScore: row.sleep_score,
    restingHr: row.resting_hr,
    acuteLoad: row.acute_load,
    weightKg: row.weight_kg,
    bodyFatPct: row.body_fat_pct,
    adherence: row.adherence,
    coachNote: row.coach_note,
    updatedAt: row.updated_at,
  };
}

type FoodRow = {
  id: string;
  date: string;
  time: string;
  meal_type: MealType;
  foods: string;
  portions: string | null;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  confidence: Confidence;
  note: string | null;
  photo_id: string | null;
  external_key: string | null;
  created_at: string;
  updated_at: string;
};

export function foodFromRow(row: FoodRow): FoodLog {
  return {
    id: row.id,
    date: row.date,
    time: row.time,
    mealType: row.meal_type,
    foods: row.foods,
    portions: row.portions,
    kcal: row.kcal,
    proteinG: row.protein_g,
    carbsG: row.carbs_g,
    fatG: row.fat_g,
    confidence: row.confidence,
    note: row.note,
    photoId: row.photo_id,
    externalKey: row.external_key,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

type BodyRow = {
  id: string;
  date: string;
  weight_kg: number | null;
  body_fat_pct: number | null;
  waist_cm: number | null;
  chest_cm: number | null;
  hips_cm: number | null;
  arms_cm: number | null;
  thigh_cm: number | null;
  resting_hr: number | null;
  note: string | null;
  external_key: string | null;
  created_at: string;
};

export function bodyFromRow(row: BodyRow): BodyMeasure {
  return {
    id: row.id,
    date: row.date,
    weightKg: row.weight_kg,
    bodyFatPct: row.body_fat_pct,
    waistCm: row.waist_cm,
    chestCm: row.chest_cm,
    hipsCm: row.hips_cm,
    armsCm: row.arms_cm,
    thighCm: row.thigh_cm,
    restingHr: row.resting_hr,
    note: row.note,
    externalKey: row.external_key,
    createdAt: row.created_at,
  };
}

export function benchmarkFromRow(row: {
  key: string;
  label: string;
  value: string;
  group_name: string;
  sort_order: number;
}): Benchmark {
  return {
    key: row.key,
    label: row.label,
    value: row.value,
    group: row.group_name,
    sortOrder: row.sort_order,
  };
}

function migrate(db: RawDb) {
  const columns = db.prepare("PRAGMA table_info(activities)").all() as { name: string }[];
  if (!columns.some((column) => column.name === "calories")) {
    db.exec("ALTER TABLE activities ADD COLUMN calories REAL");
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS sync_status (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      last_attempt_at TEXT,
      last_success_at TEXT,
      last_error TEXT,
      summary TEXT,
      running INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS garmin_tokens (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}

export function initRaw(db: RawDb) {
  db.exec(SCHEMA);
  migrate(db);
  seed(db);
}

function seed(db: RawDb) {
  const count = db.prepare("SELECT COUNT(*) AS n FROM plan_days").get() as { n: number };
  if (count.n > 0) return;
  const insertPlan = db.prepare(`
    INSERT INTO plan_days (
      date, week, weekday, session_type, title, detail, km, target_hr, duration_min,
      start_time, kcal, carbs_g, carbs_min, carbs_max, protein_g, fat_g, fuelling,
      day_type, status, swap_note, edited
    ) VALUES (
      @date, @week, @weekday, @sessionType, @title, @detail, @km, @targetHr, @durationMin,
      @startTime, @kcal, @carbsG, @carbsMin, @carbsMax, @proteinG, @fatG, @fuelling,
      @dayType, @status, @swapNote, @edited
    )
  `);
  const insertBench = db.prepare(`
    INSERT INTO benchmarks (key, label, value, group_name, sort_order)
    VALUES (@key, @label, @value, @group, @sortOrder)
  `);
  const tx = db.transaction(() => {
    db.prepare("INSERT INTO profile (id, json) VALUES (1, ?)").run(JSON.stringify(ATHLETE));
    for (const day of buildPlan()) {
      insertPlan.run({ ...day, edited: day.edited ? 1 : 0 });
    }
    for (const bench of benchmarkSeed()) insertBench.run(bench);
    db.prepare(`
      INSERT INTO body_measures (
        id, date, weight_kg, body_fat_pct, waist_cm, chest_cm, hips_cm, arms_cm, thigh_cm,
        resting_hr, note, external_key, created_at
      ) VALUES (
        'seed-body-2026-12-01', '2026-12-01', 93.1, 31, NULL, NULL, NULL, NULL, NULL,
        NULL, 'Opening measure for the block.', 'seed:body:2026-12-01', '2026-12-01T06:00:00.000Z'
      )
    `).run();
  });
  tx();
}

export function databasePath(): string {
  return process.env.DATABASE_PATH || path.join(process.cwd(), "data", "training.db");
}

export async function openDatabase(file: string): Promise<DB> {
  const { openSqlite } = await import("./sql-node");
  return openSqlite(file);
}

let singleton: Promise<DB> | null = null;

export function getDb(): Promise<DB> {
  if (onWorkers()) return openWorkerDb();
  if (!singleton) {
    singleton = openDatabase(databasePath()).catch((error) => {
      singleton = null;
      throw error;
    });
  }
  return singleton;
}

async function openWorkerDb(): Promise<DB> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = await getCloudflareContext({ async: true });
  const binding = (env as { DB?: D1Like }).DB;
  if (!binding) throw new Error("D1 binding DB is missing. Set it in wrangler.jsonc.");
  return fromD1(binding);
}
