"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GarminSync } from "@/components/garmin-sync";
import { LyftaSync } from "@/components/lyfta-sync";
import { Button } from "@/components/ui/button";
import { ErrorBlock, LoadingBlock } from "@/components/states";
import { api } from "@/lib/client";
import type { Benchmark } from "@/lib/types";

export default function MorePage() {
  const router = useRouter();
  const [rows, setRows] = useState<Benchmark[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [theme, setTheme] = useState("light");

  useEffect(() => {
    setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
    api<{ benchmarks: Benchmark[] }>("/api/v1/benchmarks")
      .then((payload) => setRows(payload.benchmarks))
      .catch((err: Error) => setError(err.message));
  }, []);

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
      <section className="rounded-2xl bg-card p-4 ring-1 ring-border">
        <h2 className="font-heading text-xl">Garmin</h2>
        <p className="mt-2 mb-3 text-sm text-muted-foreground">
          Pulls the latest activities and yesterday’s and today’s recovery. On Cloudflare the phone walks one day at a time until it catches up.
        </p>
        <GarminSync />
      </section>
      <section className="rounded-2xl bg-card p-4 ring-1 ring-border">
        <h2 className="font-heading text-xl">Lyfta</h2>
        <p className="mt-2 mb-3 text-sm text-muted-foreground">
          Pulls your gym workouts from Lyfta and compares them with the planned gym days. Garmin strength sessions are not used for gym.
        </p>
        <LyftaSync />
      </section>
      <div className="grid grid-cols-2 gap-3">
        <Link href="/body" className="rounded-2xl bg-card p-4 ring-1 ring-border">
          <p className="font-heading text-2xl">Body</p>
          <p className="text-sm text-muted-foreground">Weight, fat, tape</p>
        </Link>
        <Link href="/progress" className="rounded-2xl bg-card p-4 ring-1 ring-border">
          <p className="font-heading text-2xl">Progress</p>
          <p className="text-sm text-muted-foreground">Kilometres and trends</p>
        </Link>
      </div>
      <section className="rounded-2xl bg-card p-4 ring-1 ring-border">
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
              <div key={item.key} className="rounded-2xl bg-card px-3 py-2 ring-1 ring-border">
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
