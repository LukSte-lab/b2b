"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client";

export type LyftaStatus = {
  configured: boolean;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  summary: string | null;
  workouts: number;
};

export function syncedTime(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Dubai", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function LyftaSync({ prominent = false, onSynced }: { prominent?: boolean; onSynced?: () => void }) {
  const [status, setStatus] = useState<LyftaStatus | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    api<LyftaStatus>("/api/v1/lyfta-sync")
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);

  async function sync() {
    setSyncing(true);
    setNote(null);
    try {
      const latest = await api<LyftaStatus>("/api/v1/lyfta-sync", { method: "POST" });
      setStatus(latest);
      if (latest.configured && !latest.lastError) onSynced?.();
    } catch (err) {
      setNote(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  const syncedAt = syncedTime(status?.lastSuccessAt ?? null);
  const notConnected = status ? !status.configured : false;

  return (
    <section className="grid gap-2">
      <Button className={prominent ? "h-12 w-full text-base" : undefined} onClick={sync} disabled={syncing || notConnected}>
        {syncing ? "Syncing Lyfta…" : "Sync Lyfta"}
      </Button>
      {syncing ? (
        <div>
          <p className="text-sm text-muted-foreground">Pulling Lyfta workouts…</p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-blue-100 dark:bg-blue-950/70">
            <div className="h-full w-1/2 animate-pulse bg-primary" />
          </div>
        </div>
      ) : notConnected ? (
        <p className="text-sm text-muted-foreground">Lyfta not connected yet</p>
      ) : (
        <p className="text-sm text-muted-foreground">{syncedAt ? `Last synced ${syncedAt}` : "Last synced —"}</p>
      )}
      {!notConnected && status?.lastError ? <p className="text-sm text-destructive">{status.lastError}</p> : null}
      {!syncing && note ? <p className="text-sm text-destructive">{note}</p> : null}
    </section>
  );
}
