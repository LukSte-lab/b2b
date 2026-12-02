import { carbsLabel } from "@/lib/macros";
import { plateOnTarget, remaining, withinTenPercent } from "@/lib/nutrition";
import type { MacroLogged, PlanDay } from "@/lib/types";

function Meter({ label, value, target, unit }: { label: string; value: number; target: number; unit: string }) {
  const pct = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : 0;
  const on = withinTenPercent(value, target);
  const left = remaining(value, target);
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
        <span>{label}</span>
        <span className="num text-muted-foreground">
          {value}
          <span className="text-foreground"> / {target}{unit}</span>
          <span className={on ? "text-emerald-700" : "text-amber-700"}>
            {" "}
            · {left >= 0 ? `${left} left` : `${Math.abs(left)} over`}
          </span>
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full ${on ? "bg-emerald-600" : "bg-amber-500"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function MacroCard({ plan, logged }: { plan: PlanDay; logged: MacroLogged }) {
  const on = plateOnTarget(logged, plan);
  const carbs = carbsLabel(plan);
  return (
    <section className={`rounded-2xl bg-card p-4 ring-1 ${on ? "ring-emerald-600/70" : "ring-amber-500/80"}`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-heading text-xl">Plate</h2>
        <p className={`text-sm font-medium ${on ? "text-emerald-700" : "text-amber-700"}`}>
          {on ? "Within 10%" : "Outside 10%"}
        </p>
      </div>
      <p className="num mt-1 text-sm text-muted-foreground">
        {logged.kcal}
        <span className="text-foreground"> / {plan.kcal} kcal</span>
        <span className={withinTenPercent(logged.kcal, plan.kcal) ? "text-emerald-700" : "text-amber-700"}>
          {" "}
          · {remaining(logged.kcal, plan.kcal) >= 0
            ? `${remaining(logged.kcal, plan.kcal)} left`
            : `${Math.abs(remaining(logged.kcal, plan.kcal))} over`}
        </span>
      </p>
      <div className="mt-4 grid gap-3">
        <Meter label="Protein" value={logged.proteinG} target={plan.proteinG} unit=" g" />
        <Meter label={carbs === `${plan.carbsG} g` ? "Carbs" : `Carbs · aim ${carbs}`} value={logged.carbsG} target={plan.carbsG} unit=" g" />
        <Meter label="Fat" value={logged.fatG} target={plan.fatG} unit=" g" />
      </div>
    </section>
  );
}
