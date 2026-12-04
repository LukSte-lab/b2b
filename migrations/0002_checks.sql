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
