import fs from "fs";
import path from "path";
import { getDb, type DB } from "./db";
import { applyImport } from "./repo";
import { bundleFromSheetExport } from "./sheet-import";

/** Apply fixtures/sheet-export.json once per database. Safe to call on every request. */
export function applyBundledSheet(db: DB) {
  const existing = db.prepare("SELECT value FROM meta WHERE key = 'sheet-export'").get() as
    | { value: string }
    | undefined;
  if (existing) return;
  const file = path.join(process.cwd(), "fixtures", "sheet-export.json");
  if (!fs.existsSync(file)) return;
  const bundle = bundleFromSheetExport(JSON.parse(fs.readFileSync(file, "utf8")));
  if (!bundle) return;
  applyImport(db, bundle);
  db.prepare("INSERT INTO meta (key, value) VALUES ('sheet-export', '1')").run();
}

export function boot(): DB {
  const db = getDb();
  applyBundledSheet(db);
  return db;
}
