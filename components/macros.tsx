import { carbsLabel } from "@/lib/macros";
import type { MacroLogged, PlanDay } from "@/lib/types";

function Meter({ label, value, target }: { label: string; value: number; target: number }) {
  const pct = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : 0;
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-sm">
        <span>{label}</span>
        <span className="num text-muted-foreground">
          {value}
          <span className="text-foreground"> / {target}</span>
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function MacroCard({ plan, logged }: { plan: PlanDay; logged: MacroLogged }) {
  const carbs = carbsLabel(plan);
  return (
    <section className="rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
      <div className="flex items-baseline justify-between">
        <h2 className="font-heading text-xl">Plate</h2>
        <p className="num text-sm text-muted-foreground">
          {logged.kcal}
          <span className="text-foreground"> / {plan.kcal} kcal</span>
        </p>
      </div>
      <div className="mt-4 grid gap-3">
        <Meter label="Protein" value={logged.proteinG} target={plan.proteinG} />
        <Meter label={carbs === `${plan.carbsG} g` ? "Carbs" : `Carbs · aim ${carbs}`} value={logged.carbsG} target={plan.carbsG} />
        <Meter label="Fat" value={logged.fatG} target={plan.fatG} />
      </div>
    </section>
  );
}
