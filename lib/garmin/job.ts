import { boot } from "../boot";
import { GarminSyncError, type SyncResult } from "./types";
import { pythonGarminClient } from "./python";
import { readSyncStatus, runGarminSync, writeSyncStatus } from "./sync";

let inFlight: Promise<SyncResult> | null = null;

export function garminConfigured(): boolean {
  return Boolean(process.env.GARMIN_EMAIL && process.env.GARMIN_PASSWORD);
}

export async function executeGarminSync(): Promise<SyncResult> {
  if (inFlight) return inFlight;
  inFlight = run().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function run(): Promise<SyncResult> {
  const db = boot();
  writeSyncStatus(db, { attempt: true, running: true, error: readSyncStatus(db).lastError });
  if (!garminConfigured()) {
    const message = "Garmin is not configured. Set GARMIN_EMAIL and GARMIN_PASSWORD on the host, then Sync now.";
    writeSyncStatus(db, { running: false, error: message, summary: null });
    throw new GarminSyncError("config", message);
  }
  try {
    const result = await runGarminSync(db, pythonGarminClient());
    const summary = `${result.activities} activities (${result.matchedSheet} matched existing rows), ${result.wellness} wellness days, ${result.markedDone} done, ${result.markedPartial} partial.`;
    writeSyncStatus(db, { running: false, success: true, error: null, summary });
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Garmin sync failed.";
    writeSyncStatus(db, { running: false, error: message });
    throw error;
  }
}

export function startGarminScheduler() {
  const globalState = globalThis as { __b2bGarmin?: boolean };
  if (globalState.__b2bGarmin) return;
  globalState.__b2bGarmin = true;
  const tick = () => {
    void executeGarminSync().catch(() => {
      /* status row holds the message */
    });
  };
  setTimeout(tick, 20_000);
  setInterval(tick, 60 * 60 * 1000);
}
