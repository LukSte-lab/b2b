import fs from "fs";
import path from "path";
import { getDb, type DB } from "./db";
import { applyImport } from "./repo";
import { onWorkers } from "./runtime";
import { bundleFromSheetExport } from "./sheet-import";

/** Apply fixtures/sheet-export.json once per database. Safe to call on every request. */
export async function applyBundledSheet(db: DB) {
  const existing = (await db.prepare("SELECT value FROM meta WHERE key = 'sheet-export'").get()) as
    | { value: string }
    | undefined;
  if (existing) return;
  // On Workers the sheet is loaded with `wrangler d1 execute`, not inside a request.
  // A full import is more queries than the D1 free allowance of 50 per invocation.
  if (onWorkers()) return;
  const file = path.join(process.cwd(), "fixtures", "sheet-export.json");
  if (!fs.existsSync(file)) return;
  const bundle = bundleFromSheetExport(JSON.parse(fs.readFileSync(file, "utf8")));
  if (!bundle) return;
  await applyImport(db, bundle);
  await db.prepare("INSERT INTO meta (key, value) VALUES ('sheet-export', '1')").run();
}

export async function boot(): Promise<DB> {
  const db = await getDb();
  await applyBundledSheet(db);
  return db;
}
