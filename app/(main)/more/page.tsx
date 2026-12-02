"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ErrorBlock, LoadingBlock } from "@/components/states";
import { api } from "@/lib/client";
import type { Benchmark } from "@/lib/types";

export default function MorePage() {
  const router = useRouter();
  const [rows, setRows] = useState<Benchmark[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [theme, setTheme] = useState("light");
  const [sync, setSync] = useState<{
    configured: boolean;
    lastAttemptAt: string | null;
    lastSuccessAt: string | null;
    lastError: string | null;
    summary: string | null;
    running: boolean;
  } | null>(null);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
    api<{ benchmarks: Benchmark[] }>("/api/v1/benchmarks")
      .then((payload) => setRows(payload.benchmarks))
      .catch((err: Error) => setError(err.message));
    api<NonNullable<typeof sync>>("/api/v1/sync")
      .then(setSync)
      .catch(() => setSync(null));
  }, []);

  async function syncNow() {
    setSyncing(true);
    try {
      setSync(await api("/api/v1/sync", { method: "POST" }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    localStorage.setItem("b2b-theme", next);
    setTheme(next);
  }

  async function signOut() {
    await api("/api/v1/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const groups = new Map<string, Benchmark[]>();
  for (const row of rows ?? []) {
    const list = groups.get(row.group) ?? [];
    list.push(row);
    groups.set(row.group, list);
  }

  return (
    <div className="grid gap-4">
      <header>
        <p className="text-sm text-muted-foreground">Slobodan Eric</p>
        <h1 className="font-heading text-4xl leading-none">More</h1>
      </header>
      <section className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-heading text-xl">Garmin</h2>
          <Button onClick={syncNow} disabled={syncing || sync?.running}>
            {syncing || sync?.running ? "Syncing" : "Sync now"}
          </Button>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          {sync?.configured
            ? "Hourly sync is on. Tokens stay in D1 on Cloudflare, or on the data disk on Fly."
            : "Not configured. Cloudflare needs a token from the login script. Fly needs GARMIN_EMAIL and GARMIN_PASSWORD."}
        </p>
        <dl className="mt-3 grid gap-1 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Last success</dt>
            <dd>{sync?.lastSuccessAt ? new Date(sync.lastSuccessAt).toLocaleString("en-GB", { timeZone: "Asia/Dubai" }) : "Never"}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Last attempt</dt>
            <dd>{sync?.lastAttemptAt ? new Date(sync.lastAttemptAt).toLocaleString("en-GB", { timeZone: "Asia/Dubai" }) : "Never"}</dd>
          </div>
        </dl>
        {sync?.summary ? <p className="mt-2 text-sm">{sync.summary}</p> : null}
        {sync?.lastError ? <p className="mt-2 text-sm text-destructive">{sync.lastError}</p> : null}
      </section>
      <div className="grid grid-cols-2 gap-3">
        <Link href="/body" className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
          <p className="font-heading text-2xl">Body</p>
          <p className="text-sm text-muted-foreground">Weight, fat, tape</p>
        </Link>
        <Link href="/progress" className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
          <p className="font-heading text-2xl">Progress</p>
          <p className="text-sm text-muted-foreground">Kilometres and trends</p>
        </Link>
      </div>
      <section className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-xl">Export</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {["plan", "activities", "daily", "food", "body"].map((dataset) => (
            <a key={dataset} className="rounded-full bg-muted px-3 py-2 text-sm" href={`/api/v1/export?dataset=${dataset}&format=csv`} download>
              {dataset}.csv
            </a>
          ))}
          <a className="rounded-full bg-muted px-3 py-2 text-sm" href="/api/v1/export?dataset=all&format=json" download>
            all.json
          </a>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          An assistant pushes Garmin rows and meals to <span className="text-foreground">POST /api/v1/import</span> with the API key. The README has the shape.
        </p>
      </section>
      <div className="flex gap-2">
        <Button variant="outline" onClick={toggleTheme}>
          {theme === "dark" ? "Light mode" : "Dark mode"}
        </Button>
        <Button variant="ghost" onClick={signOut}>
          Sign out
        </Button>
      </div>
      {!rows && !error ? <LoadingBlock label="Loading benchmarks" /> : null}
      {error ? <ErrorBlock message={error} onRetry={() => location.reload()} /> : null}
      {[...groups.entries()].map(([group, items]) => (
        <section key={group}>
          <h2 className="mb-2 font-heading text-xl">{group}</h2>
          <dl className="grid gap-2">
            {items.map((item) => (
              <div key={item.key} className="rounded-2xl bg-card px-3 py-2 ring-1 ring-foreground/10">
                <dt className="text-xs text-muted-foreground">{item.label}</dt>
                <dd className="text-sm">{item.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
