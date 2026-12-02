import type { NutritionWeek } from "@/lib/nutrition";
import type { Point, WeekKm } from "@/lib/progress";

export function WeekBars({ weeks }: { weeks: WeekKm[] }) {
  const max = Math.max(1, ...weeks.flatMap((week) => [week.plannedKm, week.actualKm]));
  return (
    <div>
      <div className="flex h-36 items-end gap-1.5">
        {weeks.map((week) => (
          <div key={week.week} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <div className="flex h-full w-full items-end justify-center gap-0.5">
              <div
                className="w-2 rounded-sm bg-blue-200 dark:bg-blue-800"
                style={{ height: `${Math.max(4, (week.plannedKm / max) * 100)}%` }}
                title={`Planned ${week.plannedKm} km`}
              />
              <div
                className="w-2 rounded-sm bg-primary"
                style={{ height: `${Math.max(week.actualKm ? 4 : 0, (week.actualKm / max) * 100)}%` }}
                title={`Actual ${week.actualKm} km`}
              />
            </div>
            <span className="text-[10px] text-muted-foreground">{week.week}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 flex gap-3 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <i className="inline-block size-2 rounded-sm bg-blue-200 dark:bg-blue-800" /> Planned
        </span>
        <span className="inline-flex items-center gap-1">
          <i className="inline-block size-2 rounded-sm bg-primary" /> Run
        </span>
      </p>
    </div>
  );
}

export function NutritionBars({ weeks }: { weeks: NutritionWeek[] }) {
  return (
    <div>
      <div className="flex h-36 items-end gap-1.5">
        {weeks.map((week) => (
          <div key={week.week} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <div className="flex h-full w-full items-end justify-center">
              <div
                className={`w-3 rounded-sm ${week.days === 0 ? "bg-blue-100 dark:bg-blue-900/50" : "bg-blue-600 dark:bg-blue-500"}`}
                style={{ height: `${Math.max(week.days ? 4 : 0, week.pct)}%` }}
                title={`Week ${week.week}: ${week.onTarget} of ${week.days} days`}
              />
            </div>
            <span className="text-[10px] text-muted-foreground">{week.week}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Each bar is the share of days so far whose plate landed within 10%.</p>
    </div>
  );
}

export function Trend({
  points,
  unit,
  low,
  high,
}: {
  points: Point[];
  unit: string;
  low?: number;
  high?: number;
}) {
  if (!points.length) {
    return <p className="text-sm text-muted-foreground">Nothing plotted yet.</p>;
  }
  const width = 320;
  const height = 132;
  const pad = 18;
  const values = points.map((point) => point.value);
  if (low != null) values.push(low);
  if (high != null) values.push(high);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (index: number) =>
    pad + (points.length === 1 ? (width - pad * 2) / 2 : (index / (points.length - 1)) * (width - pad * 2));
  const y = (value: number) => height - pad - ((value - min) / span) * (height - pad * 2);
  const path = points.map((point, index) => `${index === 0 ? "M" : "L"}${x(index).toFixed(1)} ${y(point.value).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-36 w-full" role="img" aria-label={`Trend, latest ${last.value} ${unit}`}>
        {low != null && high != null ? (
          <rect
            x={pad}
            y={y(high)}
            width={width - pad * 2}
            height={Math.max(1, y(low) - y(high))}
            className="fill-primary/15"
          />
        ) : null}
        <path d={path} className="fill-none stroke-primary" strokeWidth="2.5" strokeLinejoin="round" />
        {points.map((point, index) => (
          <circle key={point.date} cx={x(index)} cy={y(point.value)} r="3.5" className="fill-primary" />
        ))}
      </svg>
      <p className="num text-sm text-muted-foreground">
        {points[0].date.slice(5)} → {last.date.slice(5)} · latest {last.value}
        {unit}
      </p>
    </div>
  );
}
