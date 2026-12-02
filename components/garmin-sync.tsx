"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client";
import { formatShortDate } from "@/lib/dates";
import { runGarminSyncLoop } from "@/lib/garmin-sync";
import { syncCatchup } from "@/lib/garmin/slice";
import type { SyncStatus } from "@/lib/garmin/types";

export function GarminSync({ prominent = false, onSynced }: { prominent?: boolean; onSynced?: () => void }) {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    api<SyncStatus>("/api/v1/sync")
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);

  async function sync() {
    setSyncing(true);
    setNote(null);
    try {
      const latest = await runGarminSyncLoop((step) => {
        setStatus(step);
        if (!step.caughtUp && step.syncedThrough) {
          const progress = syncCatchup(step.today, step.syncedThrough);
          setNote(`Syncing ${formatShortDate(step.syncedThrough)} · ${progress.done} of ${progress.total}`);
        }
      });
      setNote(null);
      if (!latest.lastError) onSynced?.();
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  const progress = status ? syncCatchup(status.today, status.syncedThrough) : null;
  const percent = progress && progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const syncedAt = status?.lastSuccessAt
    ? new Date(status.lastSuccessAt).toLocaleTimeString("en-GB", { timeZone: "Asia/Dubai", hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <section className={prominent ? "grid gap-2" : "grid gap-2"}>
      <Button className={prominent ? "h-12 w-full text-base" : undefined} onClick={sync} disabled={syncing}>
        {syncing ? "Syncing Garmin…" : "Sync Garmin"}
      </Button>
      {syncing && progress ? (
        <div>
          <p className="text-sm text-muted-foreground">{note ?? "Syncing Garmin…"}</p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-blue-100 dark:bg-blue-950/70">
            <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{syncedAt ? `Last synced ${syncedAt}` : "Last synced —"}</p>
      )}
      {status?.lastError ? <p className="text-sm text-destructive">{status.lastError}</p> : null}
      {!syncing && note ? <p className="text-sm text-destructive">{note}</p> : null}
    </section>
  );
}
