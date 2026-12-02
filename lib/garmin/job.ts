import { boot } from "../boot";
import type { DB } from "../db";
import { dubaiToday } from "../dates";
import { onWorkers } from "../runtime";
import { pullWorkerSlice } from "./connect";
import { GarminSyncError, type SyncResult } from "./types";
import { markGarminCursor, readSyncStatus, runGarminSync, writeSyncStatus } from "./sync";

let inFlight: Promise<SyncResult> | null = null;

export function garminConfigured(): boolean {
  return Boolean(process.env.GARMIN_EMAIL && process.env.GARMIN_PASSWORD);
}

/** One slice. The phone calls this again until `caughtUp` is true. */
export async function executeGarminSync(existing?: DB): Promise<SyncResult> {
  if (inFlight) return inFlight;
  inFlight = run(existing).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function run(existing?: DB): Promise<SyncResult> {
  const db = existing ?? (await boot());
  await writeSyncStatus(db, { attempt: true, running: true, error: (await readSyncStatus(db)).lastError });
  try {
    const today = dubaiToday();
    const result = onWorkers() ? await pullWorkerSlice(db, today) : await runNode(db, today);
    const summary = `${result.activities} activities (${result.matchedSheet} matched existing rows), ${result.wellness} wellness days, ${result.markedDone} done, ${result.markedPartial} partial.`;
    await writeSyncStatus(db, { running: false, success: true, error: null, summary });
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Garmin sync failed.";
    await writeSyncStatus(db, { running: false, error: message });
    throw error;
  }
}

async function runNode(db: DB, today: string): Promise<SyncResult> {
  if (!process.env.GARMIN_EMAIL || !process.env.GARMIN_PASSWORD) {
    throw new GarminSyncError("config", "Garmin is not configured. Set GARMIN_EMAIL and GARMIN_PASSWORD on the host, then Sync Garmin.");
  }
  const { pythonGarminClient } = await import("./python");
  const result = await runGarminSync(db, pythonGarminClient(), today);
  await markGarminCursor(db, today);
  return result;
}
