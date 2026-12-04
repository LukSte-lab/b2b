"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { GarminSync } from "@/components/garmin-sync";
import { LyftaSync } from "@/components/lyfta-sync";
import { Button } from "@/components/ui/button";
import { MacroCard } from "@/components/macros";
import { PlanSheet } from "@/components/plan-sheet";
import { PlanCheckCard } from "@/components/plan-check";
import { ErrorBlock, LoadingBlock } from "@/components/states";
import { api, readCache, saveCache } from "@/lib/client";
import { addDays, formatDayMonth, formatShortDate } from "@/lib/dates";
import { DAY_TYPE_LABELS, type StoredCheck, type DailyLog, type FoodLog, type PlanDay, type PlanStatus, type Profile } from "@/lib/types";
import type { Activity } from "@/lib/types";
import { formatDuration, formatKm } from "@/lib/format";

type TodayResponse = {
  today: string;
  date: string;
  countdownDays: number;
  profile: Profile;
  plan: PlanDay;
  logged: { kcal: number; proteinG: number; carbsG: number; fatG: number };
  foods: FoodLog[];
  activities: Activity[];
  daily: DailyLog | null;
  checks?: StoredCheck[];
};

export default function TodayPage() {
  const [date, setDate] = useState<string | null>(null);
  const [data, setData] = useState<TodayResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async (nextDate?: string) => {
    setLoading(true);
    const query = nextDate ? `?date=${nextDate}` : "";
    try {
      const payload = await api<TodayResponse>(`/api/v1/today${query}`);
      setData(payload);
      setDate(payload.date);
      setError(null);
      setOffline(false);
      saveCache(`b2b-today-${payload.date}`, payload);
      saveCache("b2b-today-latest", payload);
    } catch (err) {
      const cached = nextDate ? readCache<TodayResponse>(`b2b-today-${nextDate}`) : readCache<TodayResponse>("b2b-today-latest");
      if (cached) {
        setData(cached);
        setDate(cached.date);
        setOffline(true);
        setError(null);
      } else {
        setError(err instanceof Error ? err.message : "Could not load today");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function setStatus(status: PlanStatus) {
    if (!data) return;
    const next = data.plan.status === status ? "planned" : status;
    setBusy(true);
    try {
      const plan = await api<PlanDay>(`/api/v1/plan/${data.date}`, {
        method: "PATCH",
        body: JSON.stringify({ status: next }),
      });
      setData({ ...data, plan });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update");
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) return <LoadingBlock label="Loading today" />;
  if (error && !data) return <ErrorBlock message={error} onRetry={() => load(date ?? undefined)} />;
  if (!data || !date) return null;

  const { plan, daily, profile } = data;
  const countdown =
    data.countdownDays > 1
      ? `${data.countdownDays} days to ${profile.raceName}`
      : data.countdownDays === 1
        ? "Tomorrow is race day"
        : data.countdownDays === 0
          ? "Race day"
          : "Race week is behind you";

  return (
    <div className="grid gap-4">
      <header>
        <p className="text-sm text-muted-foreground">
          Week {plan.week} · {plan.weekday}
          {date === data.today ? "" : " · not today"}
        </p>
        <h1 className="font-heading text-4xl leading-none">{formatDayMonth(date)}</h1>
        <p className="mt-2 text-sm">{countdown}</p>
        {offline ? <p className="mt-1 text-sm text-hr">Offline. Showing the saved plan.</p> : null}
      </header>

      <div className="grid grid-cols-2 items-start gap-3">
        <GarminSync prominent onSynced={() => load(date)} />
        <LyftaSync prominent onSynced={() => load(date)} />
      </div>

      <div className="flex items-center justify-between">
        <Button variant="outline" onClick={() => load(addDays(date, -1))}>
          Previous
        </Button>
        <button className="text-sm text-muted-foreground" onClick={() => load()}>
          {date === data.today ? "Today" : formatShortDate(data.today)}
        </button>
        <Button variant="outline" onClick={() => load(addDays(date, 1))}>
          Next
        </Button>
      </div>

      <article className={`rounded-2xl bg-card p-4 ring-1 ${plan.sessionType === "race" ? "ring-primary" : "ring-border"}`}>
        <p className="text-sm text-muted-foreground">
          {plan.startTime || "Rest"} · {DAY_TYPE_LABELS[plan.dayType]}
        </p>
        <h2 className="mt-1 font-heading text-3xl leading-tight">{plan.title}</h2>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          {plan.km != null ? <span className="rounded-full bg-muted px-2 py-1">{formatKm(plan.km)}</span> : null}
          {plan.durationMin != null ? <span className="rounded-full bg-muted px-2 py-1">{formatDuration(plan.durationMin)}</span> : null}
          {plan.targetHr ? <span className="rounded-full bg-muted px-2 py-1 text-hr">{plan.targetHr}</span> : null}
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {(
            [
              ["done", "Done"],
              ["swapped", "Swapped"],
              ["skipped", "Skipped"],
            ] as const
          ).map(([status, label]) => (
            <Button key={status} variant={plan.status === status ? "default" : "outline"} disabled={busy} onClick={() => setStatus(status)}>
              {label}
            </Button>
          ))}
        </div>
        <div className="mt-4 rounded-xl bg-secondary px-3 py-3">
          <p className="text-xs tracking-wide text-muted-foreground uppercase">Fuelling</p>
          <p className="mt-1 text-sm leading-relaxed">{plan.fuelling}</p>
        </div>
        <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed">{plan.detail}</p>
        {plan.swapNote ? <p className="mt-3 text-sm text-muted-foreground">{plan.swapNote}</p> : null}
        <button className="mt-3 text-sm text-primary" onClick={() => setEditing(true)}>
          Edit or swap this session
        </button>
      </article>

      <PlanCheckCard checks={data.checks ?? []} onChanged={() => load(date)} />

      <MacroCard plan={plan} logged={data.logged} />
      <p className="text-sm text-muted-foreground">
        {data.foods.length ? `${data.foods.length} meal${data.foods.length === 1 ? "" : "s"} logged.` : "No food logged yet."}{" "}
        <Link href={`/fuel?date=${date}`} className="text-primary">
          Open the plate
        </Link>
      </p>

      <section className="rounded-2xl bg-card p-4 ring-1 ring-border">
        <div className="flex items-baseline justify-between">
          <h2 className="font-heading text-xl">Recovery</h2>
          <Link href={`/log?date=${date}`} className="text-sm text-primary">
            Log it
          </Link>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-3">
          <Stat label="Readiness" value={daily?.readiness} />
          <Stat label="HRV" value={daily?.hrv} unit=" ms" />
          <Stat label="Sleep" value={daily?.sleepHours} unit=" h" />
          <Stat label="Resting HR" value={daily?.restingHr} />
        </dl>
        {daily?.coachNote ? <p className="mt-3 text-sm text-muted-foreground">{daily.coachNote}</p> : null}
      </section>

      {data.activities.length ? (
        <section className="rounded-2xl bg-card p-4 ring-1 ring-border">
          <h2 className="font-heading text-xl">Logged</h2>
          <ul className="mt-2 grid gap-2">
            {data.activities.map((activity) => (
              <li key={activity.id} className="text-sm">
                <span className="font-medium">{activity.name}</span>
                <span className="text-muted-foreground">
                  {" "}
                  · {formatDuration(activity.durationMin)}
                  {activity.distanceKm ? ` · ${activity.distanceKm} km` : ""}
                  {activity.avgHr ? ` · ${activity.avgHr} bpm` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <PlanSheet day={plan} open={editing} onOpenChange={setEditing} onSaved={() => load(date)} />
    </div>
  );
}

function Stat({ label, value, unit = "" }: { label: string; value?: number | null; unit?: string }) {
  return (
    <div className="rounded-xl bg-muted px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="num font-heading text-2xl">{value == null ? "—" : `${value}${unit}`}</dd>
    </div>
  );
}
