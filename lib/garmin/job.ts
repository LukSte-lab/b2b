import { boot } from "../boot";
import type { DB } from "../db";
import { onWorkers } from "../runtime";
import { dubaiToday } from "../dates";
import { pullWorkerSlice } from "./connect";
import { GarminSyncError, type SyncResult } from "./types";
import { readSyncStatus, runGarminSync, writeSyncStatus } from "./sync";

let inFlight: Promise<SyncResult> | null = null;

export function garminConfigured(): boolean {
  return Boolean(process.env.GARMIN_EMAIL && process.env.GARMIN_PASSWORD);
}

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
    const result = onWorkers()
      ? await pullWorkerSlice(db, dubaiToday(), new Date().getUTCHours())
      : await runNode(db);
    const summary = `${result.activities} activities (${result.matchedSheet} matched existing rows), ${result.wellness} wellness days, ${result.markedDone} done, ${result.markedPartial} partial.`;
    await writeSyncStatus(db, { running: false, success: true, error: null, summary });
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Garmin sync failed.";
    await writeSyncStatus(db, { running: false, error: message });
    throw error;
  }
}

async function runNode(db: DB): Promise<SyncResult> {
  if (!process.env.GARMIN_EMAIL || !process.env.GARMIN_PASSWORD) {
    throw new GarminSyncError("config", "Garmin is not configured. Set GARMIN_EMAIL and GARMIN_PASSWORD on the host, then Sync now.");
  }
  const { pythonGarminClient } = await import("./python");
  return runGarminSync(db, pythonGarminClient());
}

export function startGarminScheduler() {
  if (onWorkers()) return;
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
