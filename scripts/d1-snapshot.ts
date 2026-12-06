/**
 * Capture or verify a remote D1 snapshot. Used by scripts/safe-deploy.sh.
 * Never prints secret values (Garmin tokens, photo bytes, passcodes).
 */
import { spawnSync } from "child_process";
import fs from "fs";
import path from "path";
import { compareSnapshots, formatSafetyReport, REDACTED_TABLES, type DbSnapshot, type TableSnapshot } from "../lib/d1-safety";

const DB = "b2b-plan";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

function runWrangler(args: string[], opts: { okExit?: boolean } = {}) {
  const result = spawnSync("npx", ["wrangler", ...args], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.status !== 0 && !opts.okExit) {
    const err = (result.stderr || result.stdout || "wrangler failed").trim();
    // Strip any accidental secret-looking assignments before throwing.
    throw new Error(err.replace(/(token|secret|password|passcode)\s*[:=]\s*\S+/gi, "$1=***"));
  }
  return result;
}

function query<T>(sql: string): T[] {
  const result = runWrangler(["d1", "execute", DB, "--remote", "--json", "--command", sql]);
  const text = result.stdout || "";
  const start = text.indexOf("[");
  if (start < 0) throw new Error("D1 execute did not return JSON");
  const parsed = JSON.parse(text.slice(start)) as { results?: T[] }[];
  return parsed[0]?.results ?? [];
}

function captureTables(): DbSnapshot {
  const tables = query<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name",
  );
  const snapshots: TableSnapshot[] = [];
  const latest: Record<string, unknown[]> = {};
  for (const { name } of tables) {
    const countRow = query<{ n: number }>(`SELECT COUNT(*) AS n FROM "${name}"`)[0];
    const count = Number(countRow?.n ?? 0);
    let keys: string[] = [];
    if (!REDACTED_TABLES.has(name)) {
      if (name === "plan_days" || name === "daily_logs") {
        keys = query<{ date: string }>(`SELECT date FROM "${name}" ORDER BY date`).map((row) => row.date);
      } else if (name === "plan_checks") {
        keys = query<{ date: string; source: string }>(`SELECT date, source FROM plan_checks`).map((row) => `${row.date}:${row.source}`);
      } else if (name === "benchmarks" || name === "meta") {
        keys = query<{ key: string }>(`SELECT key FROM "${name}"`).map((row) => row.key);
      } else if (name === "profile") {
        keys = query<{ id: string }>(`SELECT 'profile' AS id FROM profile`).map((row) => row.id);
      } else if (name === "d1_migrations") {
        keys = query<{ name: string }>(`SELECT name FROM d1_migrations`).map((row) => row.name);
      } else if (name === "integration_status" || name === "sync_status") {
        keys = query<{ id: string }>(`SELECT id FROM "${name}"`).map((row) => String(row.id));
      } else {
        // id-bearing tables: food_logs, body_measures, activities, lyfta_workouts, food_log_archive, etc.
        try {
          keys = query<{ id: string }>(`SELECT id FROM "${name}"`).map((row) => row.id);
        } catch {
          keys = [];
        }
      }
    }
    snapshots.push({ name, count, keys });
  }

  const optionalLatest: [string, string][] = [
    ["food_logs", "SELECT id, date, time, meal_type, substr(foods,1,80) AS foods, kcal, protein_g, carbs_g, fat_g, created_at FROM food_logs ORDER BY created_at DESC LIMIT 8"],
    ["body_measures", "SELECT id, date, weight_kg, body_fat_pct, created_at FROM body_measures ORDER BY date DESC, created_at DESC LIMIT 5"],
    ["plan_days", "SELECT date, weekday, session_type, title, status, swap_note FROM plan_days WHERE date >= date('now','-2 day') AND date <= date('now','+2 day') ORDER BY date"],
    ["plan_checks", "SELECT date, source, verdict FROM plan_checks ORDER BY date DESC LIMIT 8"],
    ["lyfta_workouts", "SELECT id, date, title, sets FROM lyfta_workouts ORDER BY date DESC LIMIT 5"],
    ["food_log_archive", "SELECT id, date, time, meal_type, substr(foods,1,80) AS foods, kcal, deleted_at FROM food_log_archive ORDER BY deleted_at DESC LIMIT 8"],
  ];
  for (const [name, sql] of optionalLatest) {
    try {
      latest[name] = query(sql);
    } catch {
      latest[name] = [];
    }
  }

  return { takenAt: new Date().toISOString(), tables: snapshots, latest };
}

function writeCapture(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
  const sqlPath = path.join(dir, "d1.sql");
  console.log(`Exporting D1 backup to ${sqlPath}`);
  runWrangler(["d1", "export", DB, "--remote", "--output", sqlPath, "-y"]);
  if (!fs.existsSync(sqlPath) || fs.statSync(sqlPath).size < 100) {
    throw new Error("D1 export did not write a backup file.");
  }
  const snapshot = captureTables();
  fs.writeFileSync(path.join(dir, "snapshot.json"), JSON.stringify(snapshot, null, 2));
  const lines = snapshot.tables.map((table) => `  ${table.name}: ${table.count}`);
  console.log(`Snapshot ${snapshot.takenAt}\n${lines.join("\n")}`);
  console.log(`Backup size ${fs.statSync(sqlPath).size} bytes`);
}

function verify(dir: string) {
  const file = path.join(dir, "snapshot.json");
  if (!fs.existsSync(file)) throw new Error(`No snapshot at ${file}`);
  const before = JSON.parse(fs.readFileSync(file, "utf8")) as DbSnapshot;
  const after = captureTables();
  fs.writeFileSync(path.join(dir, "snapshot-after.json"), JSON.stringify(after, null, 2));
  const diff = compareSnapshots(before, after);
  const report = formatSafetyReport(diff);
  console.log(report);
  fs.writeFileSync(path.join(dir, "verify.txt"), report + "\n");
  if (!diff.ok) {
    process.exitCode = 1;
  }
}

const [cmd, target] = process.argv.slice(2);
if (!cmd || !target) {
  console.error("Usage: tsx scripts/d1-snapshot.ts capture|verify <dir>");
  process.exit(1);
}
if (cmd === "capture") writeCapture(target);
else if (cmd === "verify") verify(target);
else {
  console.error(`Unknown command ${cmd}`);
  process.exit(1);
}
