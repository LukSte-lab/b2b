"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Trend } from "@/components/charts";
import { ErrorBlock, LoadingBlock } from "@/components/states";
import { api } from "@/lib/client";
import { dubaiToday, formatShortDate } from "@/lib/dates";
import type { BodyMeasure, Profile } from "@/lib/types";

type BodyResponse = { measures: BodyMeasure[]; profile: Profile };

const BLANK = {
  date: "",
  weightKg: "",
  bodyFatPct: "",
  waistCm: "",
  chestCm: "",
  hipsCm: "",
  armsCm: "",
  thighCm: "",
  restingHr: "",
  note: "",
};

export default function BodyPage() {
  const [data, setData] = useState<BodyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(BLANK);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await api<BodyResponse>("/api/v1/body");
      setData(payload);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load measures");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (data && !form.date) {
      setForm((current) => ({ ...current, date: dubaiToday() }));
    }
  }, [data, form.date]);

  async function save() {
    await api("/api/v1/body", {
      method: "POST",
      body: JSON.stringify({
        date: form.date,
        weightKg: num(form.weightKg),
        bodyFatPct: num(form.bodyFatPct),
        waistCm: num(form.waistCm),
        chestCm: num(form.chestCm),
        hipsCm: num(form.hipsCm),
        armsCm: num(form.armsCm),
        thighCm: num(form.thighCm),
        restingHr: num(form.restingHr),
        note: form.note || null,
      }),
    });
    setMessage("Measure saved.");
    setForm({ ...BLANK, date: form.date });
    await load();
  }

  async function remove(id: string) {
    await api(`/api/v1/body/${id}`, { method: "DELETE" });
    await load();
  }

  if (loading && !data) return <LoadingBlock label="Loading measures" />;
  if (error && !data) return <ErrorBlock message={error} onRetry={load} />;
  if (!data) return null;

  const latestWeight = [...data.measures].reverse().find((item) => item.weightKg != null);
  const latestFat = [...data.measures].reverse().find((item) => item.bodyFatPct != null);
  const { profile } = data;
  const weightPoints = data.measures.filter((item) => item.weightKg != null).map((item) => ({ date: item.date, value: item.weightKg as number }));
  const fatPoints = data.measures.filter((item) => item.bodyFatPct != null).map((item) => ({ date: item.date, value: item.bodyFatPct as number }));
  const hrPoints = data.measures.filter((item) => item.restingHr != null).map((item) => ({ date: item.date, value: item.restingHr as number }));

  return (
    <div className="grid gap-4">
      <header>
        <p className="text-sm text-muted-foreground">{profile.heightCm} cm · {profile.city}</p>
        <h1 className="font-heading text-4xl leading-none">Body</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Aim {profile.targetWeightLow}–{profile.targetWeightHigh} kg and {profile.targetBfLow}–{profile.targetBfHigh}% by race day.
        </p>
      </header>
      <section className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl bg-card p-3 ring-1 ring-foreground/10">
          <p className="text-xs text-muted-foreground">Weight</p>
          <p className="num font-heading text-3xl">{latestWeight?.weightKg ?? "—"}</p>
          <p className="text-xs text-muted-foreground">from {profile.startWeightKg} kg</p>
        </div>
        <div className="rounded-2xl bg-card p-3 ring-1 ring-foreground/10">
          <p className="text-xs text-muted-foreground">Body fat</p>
          <p className="num font-heading text-3xl">{latestFat?.bodyFatPct ?? "—"}%</p>
          <p className="text-xs text-muted-foreground">from {profile.startBodyFat}%</p>
        </div>
      </section>
      <section className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-xl">Weight</h2>
        <Trend points={weightPoints} unit=" kg" low={profile.targetWeightLow} high={profile.targetWeightHigh} />
      </section>
      <section className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-xl">Body fat</h2>
        <Trend points={fatPoints} unit="%" low={profile.targetBfLow} high={profile.targetBfHigh} />
      </section>
      <section className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-xl">Resting heart rate</h2>
        <Trend points={hrPoints} unit=" bpm" />
      </section>
      <section className="grid gap-3 rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-2xl">Log a measure</h2>
        {message ? <p className="text-sm text-primary">{message}</p> : null}
        <div className="grid gap-1.5">
          <Label htmlFor="bdate">Date</Label>
          <Input id="bdate" type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Num label="Weight kg" value={form.weightKg} onChange={(weightKg) => setForm({ ...form, weightKg })} />
          <Num label="Body fat %" value={form.bodyFatPct} onChange={(bodyFatPct) => setForm({ ...form, bodyFatPct })} />
          <Num label="Waist cm" value={form.waistCm} onChange={(waistCm) => setForm({ ...form, waistCm })} />
          <Num label="Chest cm" value={form.chestCm} onChange={(chestCm) => setForm({ ...form, chestCm })} />
          <Num label="Hips cm" value={form.hipsCm} onChange={(hipsCm) => setForm({ ...form, hipsCm })} />
          <Num label="Arms cm" value={form.armsCm} onChange={(armsCm) => setForm({ ...form, armsCm })} />
          <Num label="Thigh cm" value={form.thighCm} onChange={(thighCm) => setForm({ ...form, thighCm })} />
          <Num label="Resting HR" value={form.restingHr} onChange={(restingHr) => setForm({ ...form, restingHr })} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="bnote">Note</Label>
          <Input id="bnote" value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} />
        </div>
        <Button onClick={save} disabled={!form.date}>Save measure</Button>
      </section>
      <ul className="grid gap-2">
        {[...data.measures].reverse().map((item) => (
          <li key={item.id} className="rounded-2xl bg-card p-3 text-sm ring-1 ring-foreground/10">
            <p className="font-medium">{formatShortDate(item.date)}</p>
            <p className="text-muted-foreground">
              {item.weightKg != null ? `${item.weightKg} kg` : ""}
              {item.bodyFatPct != null ? ` · ${item.bodyFatPct}%` : ""}
              {item.waistCm != null ? ` · waist ${item.waistCm}` : ""}
              {item.chestCm != null ? ` · chest ${item.chestCm}` : ""}
              {item.hipsCm != null ? ` · hips ${item.hipsCm}` : ""}
              {item.armsCm != null ? ` · arms ${item.armsCm}` : ""}
              {item.thighCm != null ? ` · thigh ${item.thighCm}` : ""}
              {item.restingHr != null ? ` · RHR ${item.restingHr}` : ""}
            </p>
            {item.note ? <p>{item.note}</p> : null}
            <Button className="mt-2" variant="ghost" onClick={() => remove(item.id)}>Delete</Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Num({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = label.replace(/\s+/g, "-");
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
