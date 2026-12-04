"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PlanSheet } from "@/components/plan-sheet";
import { PlanCheckCard, PlanCheckLines } from "@/components/plan-check";
import { ErrorBlock, LoadingBlock } from "@/components/states";
import { api, readCache, saveCache } from "@/lib/client";
import { formatShortDate, formatWeekdayShort } from "@/lib/dates";
import { formatDuration, formatKm } from "@/lib/format";
import { WEEK_THEMES } from "@/lib/plan-data";
import type { PlanDay, Profile, StoredCheck } from "@/lib/types";

type PlanResponse = {
  today: string;
  countdownDays: number;
  raceDate: string;
  profile: Profile;
  weeks: { week: number; start: string; end: string; days: PlanDay[] }[];
  checks?: StoredCheck[];
};

export default function PlanPage() {
  const [data, setData] = useState<PlanResponse | null>(null);
  const [week, setWeek] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [editing, setEditing] = useState<PlanDay | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await api<PlanResponse>("/api/v1/plan");
      setData(payload);
      saveCache("b2b-plan", payload);
      const current = payload.weeks.find((item) => payload.today >= item.start && payload.today <= item.end);
      setWeek(current?.week ?? 1);
      setOffline(false);
      setError(null);
    } catch (err) {
      const cached = readCache<PlanResponse>("b2b-plan");
      if (cached) {
        setData(cached);
        setOffline(true);
        setError(null);
      } else {
        setError(err instanceof Error ? err.message : "Could not load the plan");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) return <LoadingBlock label="Loading the plan" />;
  if (!data && error) return <ErrorBlock message={error} onRetry={load} />;
  if (!data) return null;
  const selected = data.weeks.find((item) => item.week === week) ?? data.weeks[0];
  const km = selected.days.reduce((sum, day) => sum + (day.km ?? 0), 0);

  return (
    <div className="grid gap-4">
      <header>
        <p className="text-sm text-muted-foreground">{data.profile.raceName}</p>
        <h1 className="font-heading text-4xl leading-none">Eight weeks</h1>
        <p className="mt-2 text-sm">
          {data.countdownDays} days to {formatShortDate(data.raceDate)} · {data.profile.raceStart} · {data.profile.raceBatch}
        </p>
        {offline ? <p className="mt-1 text-sm text-hr">Offline. This is the saved plan.</p> : null}
      </header>
      <div className="grid grid-cols-9 gap-1">
        {data.weeks.map((item) => (
          <Button key={item.week} className="px-0 text-xs" variant={item.week === week ? "default" : "outline"} onClick={() => setWeek(item.week)}>
            {item.week === 0 ? "Pre" : item.week}
          </Button>
        ))}
      </div>
      <div>
        <h2 className="font-heading text-2xl">{week === 0 ? "Before the block" : WEEK_THEMES[week - 1]}</h2>
        <p className="text-sm text-muted-foreground">
          {formatShortDate(selected.start)} – {formatShortDate(selected.end)} · {km.toFixed(1)} km {week === 0 ? "logged" : "planned"}
        </p>
      </div>
      {(data.checks ?? []).some((c) => c.suggestion && c.suggestionState === "open") ? (
        <PlanCheckCard checks={(data.checks ?? []).filter((c) => c.suggestion && c.suggestionState === "open")} onChanged={load} />
      ) : null}
      <ul className="grid gap-2">
        {selected.days.map((day) => {
          const isToday = day.date === data.today;
          return (
            <li key={day.date}>
              <button
                className={`w-full rounded-2xl bg-card p-3 text-left ring-1 ${isToday ? "ring-primary" : "ring-border"}`}
                onClick={() => setEditing(day)}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm text-muted-foreground">
                    {formatWeekdayShort(day.date)} {formatShortDate(day.date)}
                    {day.startTime ? ` · ${day.startTime}` : ""}
                  </p>
                  <Badge variant={day.status === "planned" ? "outline" : day.status === "skipped" ? "destructive" : "secondary"}>
                    {day.status}
                  </Badge>
                </div>
                <p className="mt-1 font-medium">{day.title}</p>
                <p className="text-sm text-muted-foreground">
                  {day.km != null ? formatKm(day.km) : day.durationMin ? formatDuration(day.durationMin) : "No load"}
                  {day.targetHr ? ` · ${day.targetHr}` : ""}
                </p>
                <PlanCheckLines checks={(data.checks ?? []).filter((c) => c.date === day.date)} />
              </button>
            </li>
          );
        })}
      </ul>
      <PlanSheet day={editing} open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)} onSaved={load} />
    </div>
  );
}
