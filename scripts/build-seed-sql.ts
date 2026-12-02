import fs from "fs";
import os from "os";
import path from "path";
import Database from "better-sqlite3";
import { applyBundledSheet } from "../lib/boot";
import { openDatabase } from "../lib/db";

async function main() {
const file = path.join(os.tmpdir(), `b2b-seed-${process.pid}.db`);
fs.rmSync(file, { force: true });
const db = await openDatabase(file);
await applyBundledSheet(db);

const raw = new Database(file, { readonly: true });
const tables = ["profile", "plan_days", "benchmarks", "activities", "daily_logs", "food_logs", "body_measures", "meta"];

function literal(value: unknown): string {
  if (value == null) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  if (typeof Buffer !== "undefined" && Buffer.isBuffer(value)) return `X'${value.toString("hex")}'`;
  return `'${String(value).replace(/'/g, "''")}'`;
}

const lines = ["-- Sheet seed for D1. Re-running replaces rows with the same primary key."];
for (const table of tables) {
  const columns = raw.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  const names = columns.map((column) => column.name);
  const rows = raw.prepare(`SELECT * FROM ${table}`).all() as Record<string, unknown>[];
  for (const row of rows) {
    lines.push(
      `INSERT OR REPLACE INTO ${table} (${names.join(", ")}) VALUES (${names.map((name) => literal(row[name])).join(", ")});`,
    );
  }
}
process.stdout.write(`${lines.join("\n")}\n`);
raw.close();
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Seed failed."}\n`);
  process.exit(1);
});
