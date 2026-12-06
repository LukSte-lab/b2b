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
