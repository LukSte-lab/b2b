"use client";

import { useCallback, useEffect, useState } from "react";
import { NutritionBars, Trend, WeekBars } from "@/components/charts";
import { ErrorBlock, LoadingBlock } from "@/components/states";
import { api } from "@/lib/client";
import { formatShortDate } from "@/lib/dates";
import type { ProgressReport } from "@/lib/progress";

export default function ProgressPage() {
  const [data, setData] = useState<ProgressReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api<ProgressReport>("/api/v1/progress"));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load progress");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) return <LoadingBlock label="Loading progress" />;
  if (error && !data) return <ErrorBlock message={error} onRetry={load} />;
  if (!data) return null;

  const planned = data.weeks.reduce((sum, week) => sum + week.plannedKm, 0);
  const actual = data.weeks.reduce((sum, week) => sum + week.actualKm, 0);

  return (
    <div className="grid gap-4">
      <header>
        <p className="text-sm text-muted-foreground">Through today, Dubai time</p>
        <h1 className="font-heading text-4xl leading-none">Progress</h1>
      </header>
      <section className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
        <p className="text-sm text-muted-foreground">Adherence</p>
        <p className="num font-heading text-5xl">{data.adherence.pct}%</p>
        <p className="text-sm text-muted-foreground">
          {data.adherence.hit} of {data.adherence.total} days on the plan. A past rest day counts. A training day counts once you mark it done or swapped.
        </p>
        {data.openDays.length ? (
          <ul className="mt-3 grid gap-1 text-sm">
            {data.openDays.map((day) => (
              <li key={day.date} className="text-muted-foreground">
                {formatShortDate(day.date)} · {day.title} not logged
              </li>
            ))}
          </ul>
        ) : null}
      </section>
      <section className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-xl">Plate adherence</h2>
        <p className="mb-3 text-sm text-muted-foreground">
          Week {data.nutrition.find((week) => week.days > 0)?.week ?? 1}:{" "}
          {data.nutrition.find((week) => week.days > 0)?.onTarget ?? 0} of{" "}
          {data.nutrition.find((week) => week.days > 0)?.days ?? 0} days within 10% of kcal, protein, carbs, and fat.
        </p>
        <NutritionBars weeks={data.nutrition} />
      </section>
      <section className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-xl">Weekly kilometres</h2>
        <p className="mb-3 text-sm text-muted-foreground">
          {actual.toFixed(1)} km run of {planned.toFixed(1)} km planned
        </p>
        <WeekBars weeks={data.weeks} />
      </section>
      <section className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-xl">Long-run build</h2>
        <ul className="mt-3 grid gap-2">
          {data.longRuns.map((run) => (
            <li key={run.date} className="flex items-baseline justify-between gap-3 text-sm">
              <span>
                {formatShortDate(run.date)}
                <span className="block text-muted-foreground">{run.title}</span>
              </span>
              <span className="num">
                {run.actualKm ?? "—"}
                <span className="text-muted-foreground"> / {run.plannedKm}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-xl">Weight vs aim</h2>
        <Trend points={data.weight} unit=" kg" low={data.targets.weightLow} high={data.targets.weightHigh} />
      </section>
      <section className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-xl">Readiness</h2>
        <Trend points={data.readiness} unit="" />
      </section>
      <section className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-xl">HRV</h2>
        <Trend points={data.hrv} unit=" ms" />
      </section>
      <section className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-xl">Sleep</h2>
        <Trend points={data.sleep} unit=" h" />
      </section>
    </div>
  );
}
