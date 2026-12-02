import { api } from "./client";
import type { SyncStatus } from "./garmin/types";

/** One POST is one small slice. Repeat until yesterday and today are covered. */
export async function runGarminSyncLoop(onStep: (status: SyncStatus) => void): Promise<SyncStatus> {
  let latest: SyncStatus | null = null;
  for (let step = 0; step < 90; step += 1) {
    latest = await api<SyncStatus>("/api/v1/sync", { method: "POST" });
    onStep(latest);
    if (latest.lastError || latest.caughtUp) return latest;
  }
  return latest as SyncStatus;
}
