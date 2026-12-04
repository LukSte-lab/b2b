"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client";
import type { StoredCheck } from "@/lib/types";

const TONE: Record<string, string> = {
  done: "bg-primary text-primary-foreground",
  partial: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100",
  swapped: "bg-blue-100 text-blue-900 dark:bg-blue-900/50 dark:text-blue-100",
  missed: "bg-destructive/10 text-destructive",
};

export function VerdictPill({ verdict }: { verdict: string }) {
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ${TONE[verdict] ?? "bg-muted"}`}>{verdict}</span>
  );
}

/** Compact one-liners for the Plan list. */
export function PlanCheckLines({ checks }: { checks: StoredCheck[] }) {
  if (!checks.length) return null;
  return (
    <ul className="mt-1 grid gap-0.5">
      {checks.map((c) => (
        <li key={`${c.date}-${c.source}`} className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <VerdictPill verdict={c.verdict} />
          <span className="min-w-0 break-words">
            {c.reason.replace(/^(Done|Partial|Swapped|Missed|Different session):\s*/, "")}
            {c.source === "lyfta" ? " · Lyfta" : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Full card for Today, with the suggested adjustment and accept/keep buttons. */
export function PlanCheckCard({ checks, onChanged }: { checks: StoredCheck[]; onChanged?: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!checks.length) return null;

  async function resolve(c: StoredCheck, action: "accept" | "dismiss") {
    setBusy(`${c.source}-${action}`);
    setError(null);
    try {
      await api("/api/v1/checks/resolve", { method: "POST", body: JSON.stringify({ date: c.date, source: c.source, action }) });
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the plan");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="rounded-2xl bg-card p-4 ring-1 ring-border">
      <h2 className="font-heading text-xl">Plan check</h2>
      <ul className="mt-3 grid gap-3">
        {checks.map((c) => (
          <li key={`${c.date}-${c.source}`} className="grid gap-2">
            <div className="flex items-start gap-2 text-sm">
              <VerdictPill verdict={c.verdict} />
              <span className="min-w-0 break-words">
                {c.reason.replace(/^(Done|Partial|Swapped|Missed|Different session):\s*/, "")}
                <span className="text-muted-foreground"> · {c.source === "lyfta" ? "Lyfta" : "Garmin"}</span>
              </span>
            </div>
            {c.suggestion && c.suggestionState === "open" ? (
              <div className="rounded-xl bg-secondary px-3 py-3">
                <p className="text-sm">Suggested: {c.suggestion}</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Button variant="outline" className="h-11" disabled={busy !== null} onClick={() => resolve(c, "dismiss")}>
                    Keep plan
                  </Button>
                  <Button className="h-11" disabled={busy !== null} onClick={() => resolve(c, "accept")}>
                    {busy === `${c.source}-accept` ? "Moving…" : "Accept"}
                  </Button>
                </div>
              </div>
            ) : c.suggestion && c.suggestionState === "accepted" ? (
              <p className="text-xs text-muted-foreground">Adjustment accepted.</p>
            ) : null}
          </li>
        ))}
      </ul>
      {error ? <p className="mt-2 text-sm text-destructive">{error}</p> : null}
    </section>
  );
}
