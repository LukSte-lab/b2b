"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { MacroCard } from "@/components/macros";
import { ErrorBlock, EmptyLine, LoadingBlock } from "@/components/states";
import { api } from "@/lib/client";
import { addDays, formatLongDate } from "@/lib/dates";
import { carbsLabel } from "@/lib/macros";
import { CONFIDENCE, DAY_TYPE_LABELS, MEAL_LABELS, MEAL_TYPES, type Confidence, type FoodLog, type MealType, type PlanDay } from "@/lib/types";

type FuelResponse = {
  date: string;
  foods: FoodLog[];
  logged: { kcal: number; proteinG: number; carbsG: number; fatG: number };
  plan: PlanDay | null;
};

const BLANK = {
  id: "",
  time: "08:00",
  mealType: "breakfast" as MealType,
  foods: "",
  portions: "",
  kcal: "",
  proteinG: "",
  carbsG: "",
  fatG: "",
  confidence: "medium" as Confidence,
  note: "",
  photoName: "",
  file: null as File | null,
};

export default function FuelPage() {
  return (
    <Suspense fallback={<LoadingBlock label="Loading fuel" />}>
      <FuelInner />
    </Suspense>
  );
}

function FuelInner() {
  const params = useSearchParams();
  const initial = params.get("date");
  const [date, setDate] = useState<string | null>(initial);
  const [data, setData] = useState<FuelResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(BLANK);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async (next?: string) => {
    setLoading(true);
    try {
      const payload = await api<FuelResponse>(`/api/v1/food${next ? `?date=${next}` : ""}`);
      setData(payload);
      setDate(payload.date);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load food");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(initial ?? undefined);
  }, [initial, load]);

  function startEdit(meal?: FoodLog) {
    setForm(
      meal
        ? {
            id: meal.id,
            time: meal.time,
            mealType: meal.mealType,
            foods: meal.foods,
            portions: meal.portions ?? "",
            kcal: String(meal.kcal),
            proteinG: String(meal.proteinG),
            carbsG: String(meal.carbsG),
            fatG: String(meal.fatG),
            confidence: meal.confidence,
            note: meal.note ?? "",
            photoName: meal.photoId ? "Photo attached" : "",
            file: null,
          }
        : { ...BLANK, time: new Date().toTimeString().slice(0, 5) },
    );
    setOpen(true);
  }

  async function save() {
    if (!date) return;
    const body = new FormData();
    body.set("date", date);
    body.set("time", form.time);
    body.set("mealType", form.mealType);
    body.set("foods", form.foods);
    body.set("portions", form.portions);
    body.set("kcal", form.kcal || "0");
    body.set("proteinG", form.proteinG || "0");
    body.set("carbsG", form.carbsG || "0");
    body.set("fatG", form.fatG || "0");
    body.set("confidence", form.confidence);
    body.set("note", form.note);
    if (form.file) body.set("photo", form.file);
    const path = form.id ? `/api/v1/food/${form.id}` : "/api/v1/food";
    await api(path, { method: form.id ? "PATCH" : "POST", body });
    setOpen(false);
    setMessage("Meal saved.");
    await load(date);
  }

  async function remove(id: string) {
    if (!date) return;
    await api(`/api/v1/food/${id}`, { method: "DELETE" });
    await load(date);
  }

  if (loading && !data) return <LoadingBlock label="Loading fuel" />;
  if (error && !data) return <ErrorBlock message={error} onRetry={() => load(date ?? undefined)} />;
  if (!data || !date || !data.plan) return <ErrorBlock message="That day is outside the plan." onRetry={() => load()} />;

  return (
    <div className="grid gap-4">
      <header>
        <p className="text-sm text-muted-foreground">{DAY_TYPE_LABELS[data.plan.dayType]}</p>
        <h1 className="font-heading text-4xl leading-none">Fuel</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {data.plan.kcal} kcal · {carbsLabel(data.plan)} carbs · {data.plan.proteinG} g protein · {data.plan.fatG} g fat
        </p>
      </header>
      <div className="flex items-center justify-between">
        <Button variant="outline" onClick={() => load(addDays(date, -1))}>Previous</Button>
        <p className="text-sm">{formatLongDate(date)}</p>
        <Button variant="outline" onClick={() => load(addDays(date, 1))}>Next</Button>
      </div>
      <MacroCard plan={data.plan} logged={data.logged} />
      <p className="text-sm leading-relaxed text-muted-foreground">{data.plan.fuelling}</p>
      {message ? <p className="text-sm text-primary">{message}</p> : null}
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-2xl">Logged</h2>
        <Button onClick={() => startEdit()}>Add meal</Button>
      </div>
      {data.foods.length === 0 ? <EmptyLine>Nothing logged yet. The target still stands.</EmptyLine> : null}
      <ul className="grid gap-2">
        {data.foods.map((meal) => (
          <li key={meal.id} className="rounded-2xl bg-card p-3 ring-1 ring-foreground/10">
            <p className="text-xs text-muted-foreground uppercase">
              {meal.time} · {MEAL_LABELS[meal.mealType]} · {meal.confidence} confidence
            </p>
            <p className="mt-1 font-medium">{meal.foods}</p>
            {meal.portions ? <p className="text-sm text-muted-foreground">{meal.portions}</p> : null}
            <p className="num mt-1 text-sm">
              {meal.kcal} kcal · P {meal.proteinG} · C {meal.carbsG} · F {meal.fatG}
            </p>
            {meal.note ? <p className="mt-1 text-sm">{meal.note}</p> : null}
            {meal.photoId ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/v1/media/${meal.photoId}`} alt="Meal" className="mt-2 h-28 w-full rounded-xl object-cover" />
            ) : null}
            <div className="mt-2 flex gap-2">
              <Button variant="outline" onClick={() => startEdit(meal)}>Edit</Button>
              <Button variant="ghost" onClick={() => remove(meal.id)}>Delete</Button>
            </div>
          </li>
        ))}
      </ul>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[88dvh] overflow-y-auto rounded-t-3xl">
          <SheetHeader>
            <SheetTitle className="font-heading text-2xl">{form.id ? "Edit meal" : "Add meal"}</SheetTitle>
          </SheetHeader>
          <div className="grid gap-3 px-4 pb-6">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="time">Time</Label>
                <Input id="time" type="time" value={form.time} onChange={(event) => setForm({ ...form, time: event.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label>Meal</Label>
                <Select value={form.mealType} onValueChange={(value) => setForm({ ...form, mealType: value as MealType })}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {MEAL_TYPES.map((type) => (
                      <SelectItem key={type} value={type}>{MEAL_LABELS[type]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="foods">Foods</Label>
              <Textarea id="foods" rows={3} value={form.foods} onChange={(event) => setForm({ ...form, foods: event.target.value })} placeholder="Eggs, rice, dates, honey" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="portions">Portions</Label>
              <Input id="portions" value={form.portions} onChange={(event) => setForm({ ...form, portions: event.target.value })} placeholder="2 eggs, 150 g rice" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Num label="kcal" value={form.kcal} onChange={(kcal) => setForm({ ...form, kcal })} />
              <Num label="Protein" value={form.proteinG} onChange={(proteinG) => setForm({ ...form, proteinG })} />
              <Num label="Carbs" value={form.carbsG} onChange={(carbsG) => setForm({ ...form, carbsG })} />
              <Num label="Fat" value={form.fatG} onChange={(fatG) => setForm({ ...form, fatG })} />
            </div>
            <div className="grid gap-1.5">
              <Label>Confidence</Label>
              <Select value={form.confidence} onValueChange={(value) => setForm({ ...form, confidence: value as typeof form.confidence })}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CONFIDENCE.map((item) => (
                    <SelectItem key={item} value={item}>{item}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="note">Note</Label>
              <Input id="note" value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="photo">Photo</Label>
              <Input
                id="photo"
                type="file"
                accept="image/*"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  setForm({ ...form, file, photoName: file?.name ?? "" });
                }}
              />
              {form.photoName ? <p className="text-xs text-muted-foreground">{form.photoName}</p> : null}
            </div>
            <Button onClick={save} disabled={!form.foods.trim()}>Save meal</Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function Num({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={label}>{label}</Label>
      <Input id={label} inputMode="decimal" value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}
