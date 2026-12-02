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
