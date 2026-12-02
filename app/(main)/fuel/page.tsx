"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { MealFlow } from "@/components/meal-flow";
import { MacroCard } from "@/components/macros";
import { ErrorBlock, EmptyLine, LoadingBlock } from "@/components/states";
import { api } from "@/lib/client";
import { addDays, formatLongDate } from "@/lib/dates";
import { carbsLabel } from "@/lib/macros";
import { DAY_TYPE_LABELS, MEAL_LABELS, type FoodLog, type PlanDay } from "@/lib/types";

type FuelResponse = {
  date: string;
  foods: FoodLog[];
  logged: { kcal: number; proteinG: number; carbsG: number; fatG: number };
  plan: PlanDay | null;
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
  const [editing, setEditing] = useState<FoodLog | null>(null);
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
    setEditing(meal ?? null);
    setOpen(true);
  }

  async function saved() {
    setOpen(false);
    setMessage("Meal saved.");
    if (date) await load(date);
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
        <Button className="h-11 px-4 text-base" onClick={() => startEdit()}>Add meal</Button>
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
      {date ? <MealFlow open={open} date={date} meal={editing} onClose={() => setOpen(false)} onSaved={saved} /> : null}
    </div>
  );
}
