"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ErrorBlock, EmptyLine, LoadingBlock } from "@/components/states";
import { api } from "@/lib/client";
import { addDays, formatLongDate } from "@/lib/dates";
import { formatDuration, formatKm, formatPace, parsePace } from "@/lib/format";
import { ACTIVITY_KINDS, type Activity, type ActivityKind, type DailyLog, type PlanDay } from "@/lib/types";

type TodayResponse = {
  date: string;
  today: string;
  plan: PlanDay;
  activities: Activity[];
  daily: DailyLog | null;
};

const EMPTY_FORM = {
  id: "",
  kind: "run" as ActivityKind,
  name: "",
  durationMin: "",
  distanceKm: "",
  pace: "",
  avgHr: "",
  maxHr: "",
  trainingEffectAerobic: "",
  trainingEffectAnaerobic: "",
  trainingLoad: "",
  notes: "",
};

export default function LogPage() {
  return (
    <Suspense fallback={<LoadingBlock label="Loading the log" />}>
      <LogInner />
    </Suspense>
  );
}

function LogInner() {
  const params = useSearchParams();
  const initial = params.get("date");
  const [date, setDate] = useState(initial);
  const [data, setData] = useState<TodayResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [recovery, setRecovery] = useState({
    readiness: "",
    hrv: "",
    sleepHours: "",
    sleepScore: "",
    restingHr: "",
    acuteLoad: "",
    weightKg: "",
    bodyFatPct: "",
    coachNote: "",
  });
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async (next?: string) => {
    setLoading(true);
    try {
      const payload = await api<TodayResponse>(`/api/v1/today${next ? `?date=${next}` : ""}`);
      setData(payload);
      setDate(payload.date);
      const daily = payload.daily;
      setRecovery({
        readiness: daily?.readiness?.toString() ?? "",
        hrv: daily?.hrv?.toString() ?? "",
        sleepHours: daily?.sleepHours?.toString() ?? "",
        sleepScore: daily?.sleepScore?.toString() ?? "",
        restingHr: daily?.restingHr?.toString() ?? "",
        acuteLoad: daily?.acuteLoad?.toString() ?? "",
        weightKg: daily?.weightKg?.toString() ?? "",
        bodyFatPct: daily?.bodyFatPct?.toString() ?? "",
        coachNote: daily?.coachNote ?? "",
      });
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the log");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(initial ?? undefined);
  }, [initial, load]);

  function edit(activity?: Activity) {
    setForm(
      activity
        ? {
            id: activity.id,
            kind: activity.kind,
            name: activity.name,
            durationMin: activity.durationMin?.toString() ?? "",
            distanceKm: activity.distanceKm?.toString() ?? "",
            pace: formatPace(activity.paceSecPerKm),
            avgHr: activity.avgHr?.toString() ?? "",
            maxHr: activity.maxHr?.toString() ?? "",
            trainingEffectAerobic: activity.trainingEffectAerobic?.toString() ?? "",
            trainingEffectAnaerobic: activity.trainingEffectAnaerobic?.toString() ?? "",
            trainingLoad: activity.trainingLoad?.toString() ?? "",
            notes: activity.notes ?? "",
          }
        : { ...EMPTY_FORM, kind: guessKind(data?.plan), name: data?.plan.title ?? "" },
    );
    setOpen(true);
  }

  async function saveActivity() {
    if (!date) return;
    const body = {
      date,
      kind: form.kind,
      name: form.name,
      durationMin: num(form.durationMin),
      distanceKm: num(form.distanceKm),
      pace: form.pace,
      paceSecPerKm: form.pace ? parsePace(form.pace) : null,
      avgHr: num(form.avgHr),
      maxHr: num(form.maxHr),
      trainingEffectAerobic: num(form.trainingEffectAerobic),
      trainingEffectAnaerobic: num(form.trainingEffectAnaerobic),
      trainingLoad: num(form.trainingLoad),
      notes: form.notes || null,
      source: "manual",
    };
    if (form.id) await api(`/api/v1/activities/${form.id}`, { method: "PATCH", body: JSON.stringify(body) });
    else await api("/api/v1/activities", { method: "POST", body: JSON.stringify(body) });
    setOpen(false);
    setMessage("Activity saved.");
    await load(date);
  }

  async function remove(id: string) {
    if (!date) return;
    await api(`/api/v1/activities/${id}`, { method: "DELETE" });
    await load(date);
  }

  async function saveRecovery() {
    if (!date) return;
    await api(`/api/v1/daily/${date}`, {
      method: "PUT",
      body: JSON.stringify({
        readiness: num(recovery.readiness),
        hrv: num(recovery.hrv),
        sleepHours: num(recovery.sleepHours),
        sleepScore: num(recovery.sleepScore),
        restingHr: num(recovery.restingHr),
        acuteLoad: num(recovery.acuteLoad),
        weightKg: num(recovery.weightKg),
        bodyFatPct: num(recovery.bodyFatPct),
        coachNote: recovery.coachNote || null,
      }),
    });
    setMessage("Recovery saved.");
    await load(date);
  }

  if (loading && !data) return <LoadingBlock label="Loading the log" />;
  if (error && !data) return <ErrorBlock message={error} onRetry={() => load(date ?? undefined)} />;
  if (!data || !date) return null;

  return (
    <div className="grid gap-4">
      <header>
        <p className="text-sm text-muted-foreground">Activity vs plan</p>
        <h1 className="font-heading text-4xl leading-none">Log</h1>
      </header>
      <div className="flex items-center justify-between">
        <Button variant="outline" onClick={() => load(addDays(date, -1))}>Previous</Button>
        <p className="text-center text-sm">{formatLongDate(date)}</p>
        <Button variant="outline" onClick={() => load(addDays(date, 1))}>Next</Button>
      </div>
      <section className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
        <p className="text-xs tracking-wide text-muted-foreground uppercase">Planned</p>
        <p className="mt-1 font-medium">{data.plan.title}</p>
        <p className="text-sm text-muted-foreground">
          {data.plan.status}
          {data.plan.km != null ? ` · ${formatKm(data.plan.km)}` : ""}
          {data.plan.targetHr ? ` · ${data.plan.targetHr}` : ""}
        </p>
      </section>
      {message ? <p className="text-sm text-primary">{message}</p> : null}
      <section className="grid gap-2">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-2xl">Actual</h2>
          <Button onClick={() => edit()}>Add</Button>
        </div>
        {data.activities.length === 0 ? <EmptyLine>No activity logged for this day.</EmptyLine> : null}
        {data.activities.map((activity) => (
          <article key={activity.id} className="rounded-2xl bg-card p-3 ring-1 ring-foreground/10">
            <p className="text-xs text-muted-foreground uppercase">{activity.kind}</p>
            <p className="font-medium">{activity.name}</p>
            <p className="text-sm text-muted-foreground">
              {formatDuration(activity.durationMin)}
              {activity.distanceKm != null ? ` · ${activity.distanceKm} km` : ""}
              {activity.paceSecPerKm ? ` · ${formatPace(activity.paceSecPerKm)}/km` : ""}
              {activity.avgHr ? ` · ${activity.avgHr} bpm` : ""}
              {activity.trainingLoad != null ? ` · load ${activity.trainingLoad}` : ""}
              {activity.calories != null ? ` · ${Math.round(activity.calories)} kcal` : ""}
              {activity.trainingEffectAerobic != null ? ` · TE ${activity.trainingEffectAerobic}` : ""}
            </p>
            {activity.notes ? <p className="mt-1 text-sm">{activity.notes}</p> : null}
            <div className="mt-2 flex gap-2">
              <Button variant="outline" onClick={() => edit(activity)}>Edit</Button>
              <Button variant="ghost" onClick={() => remove(activity.id)}>Delete</Button>
            </div>
          </article>
        ))}
      </section>
      <section className="grid gap-3 rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-2xl">Recovery</h2>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Readiness" value={recovery.readiness} onChange={(value) => setRecovery({ ...recovery, readiness: value })} />
          <Field label="HRV (ms)" value={recovery.hrv} onChange={(value) => setRecovery({ ...recovery, hrv: value })} />
          <Field label="Sleep (h)" value={recovery.sleepHours} onChange={(value) => setRecovery({ ...recovery, sleepHours: value })} />
          <Field label="Sleep score" value={recovery.sleepScore} onChange={(value) => setRecovery({ ...recovery, sleepScore: value })} />
          <Field label="Resting HR" value={recovery.restingHr} onChange={(value) => setRecovery({ ...recovery, restingHr: value })} />
          <Field label="Acute load" value={recovery.acuteLoad} onChange={(value) => setRecovery({ ...recovery, acuteLoad: value })} />
          <Field label="Weight (kg)" value={recovery.weightKg} onChange={(value) => setRecovery({ ...recovery, weightKg: value })} />
          <Field label="Body fat %" value={recovery.bodyFatPct} onChange={(value) => setRecovery({ ...recovery, bodyFatPct: value })} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="coach">Coach note</Label>
          <Textarea id="coach" rows={3} value={recovery.coachNote} onChange={(event) => setRecovery({ ...recovery, coachNote: event.target.value })} />
        </div>
        <Button onClick={saveRecovery}>Save recovery</Button>
      </section>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[88dvh] overflow-y-auto rounded-t-3xl">
          <SheetHeader>
            <SheetTitle className="font-heading text-2xl">{form.id ? "Edit activity" : "Add activity"}</SheetTitle>
          </SheetHeader>
          <div className="grid gap-3 px-4 pb-6">
            <div className="grid gap-1.5">
              <Label>Kind</Label>
              <Select value={form.kind} onValueChange={(value) => setForm({ ...form, kind: value as ActivityKind })}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ACTIVITY_KINDS.map((kind) => (
                    <SelectItem key={kind} value={kind}>{kind}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="aname">Name</Label>
              <Input id="aname" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Duration (min)" value={form.durationMin} onChange={(value) => setForm({ ...form, durationMin: value })} />
              <Field label="Distance (km)" value={form.distanceKm} onChange={(value) => setForm({ ...form, distanceKm: value })} />
              <Field label="Pace (m:ss)" value={form.pace} onChange={(value) => setForm({ ...form, pace: value })} />
              <Field label="Avg HR" value={form.avgHr} onChange={(value) => setForm({ ...form, avgHr: value })} />
              <Field label="Max HR" value={form.maxHr} onChange={(value) => setForm({ ...form, maxHr: value })} />
              <Field label="Training load" value={form.trainingLoad} onChange={(value) => setForm({ ...form, trainingLoad: value })} />
              <Field label="Aerobic TE" value={form.trainingEffectAerobic} onChange={(value) => setForm({ ...form, trainingEffectAerobic: value })} />
              <Field label="Anaerobic TE" value={form.trainingEffectAnaerobic} onChange={(value) => setForm({ ...form, trainingEffectAnaerobic: value })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="notes">Note</Label>
              <Textarea id="notes" rows={3} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
            </div>
            <Button onClick={saveActivity} disabled={!form.name}>Save activity</Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = label.replace(/\s+/g, "-").toLowerCase();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} inputMode="decimal" value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

function num(value: string): number | null {
  if (!value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function guessKind(plan?: PlanDay): ActivityKind {
  if (!plan) return "run";
  if (plan.sessionType === "ride") return "ride";
  if (plan.sessionType.startsWith("gym")) return "gym";
  if (plan.sessionType === "hike") return "hike";
  if (plan.sessionType === "rest") return "other";
  return "run";
}
