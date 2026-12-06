import type { DB } from "./db";
import { dubaiToday } from "./dates";
import { listActivities, listDaily, listFood, listPlan } from "./repo";
import { listChecks } from "./checks-store";
import { readIntegrationStatus, writeIntegrationStatus } from "./lyfta/sync";
import type { Activity } from "./types";

const PLAN_START = "2026-11-30";

export type TrackerCell = string | number | null;

export type TrackerRow = {
  date: string;
  /** Columns C..T of Daily Tracker (B, U, V, W are formulas and are never written). */
  cToJ: TrackerCell[]; // C..J: actual, duration, distance, pace, avg HR, max HR, aerobic TE, training load
  kToR: TrackerCell[]; // K..R: readiness, HRV, sleep h, sleep score, resting HR, acute load, weight, body fat
  doneVsPlan: string | null; // S
  check: string | null; // T, appended under any existing coach note
};

export type FoodRow = {
  date: string;
  time: string;
  meal: string;
  foods: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  confidence: string;
  note: string;
};

export type SheetPayload = { secret: string; tracker: TrackerRow[]; food: FoodRow[] };

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function activityText(a: Activity): string {
  const bits: string[] = [];
  if (a.distanceKm) bits.push(`${Math.round(a.distanceKm * 100) / 100} km`);
  if (a.durationMin) {
    const total = Math.round(a.durationMin * 60);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    bits.push(h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`);
  }
  return `${cap(a.kind === "gym" ? "Strength" : a.kind)}: ${a.name}${bits.length ? ` (${bits.join(", ")})` : ""}`;
}

function pace(a: Activity): string | null {
  if (!a.paceSecPerKm) return null;
  const m = Math.floor(a.paceSecPerKm / 60);
  const s = Math.round(a.paceSecPerKm % 60);
  return `${m}:${String(s).padStart(2, "0")}/km`;
}


export async function buildSheetPayload(db: DB, secret: string, today = dubaiToday()): Promise<Omit<SheetPayload, "secret"> & { secret: string }> {
  const plan = await listPlan(db);
  const acts = await listActivities(db);
  const daily = await listDaily(db);
  const foods = await listFood(db);
  const checks = await listChecks(db);
  const tracker: TrackerRow[] = [];
  for (const day of plan) {
    if (day.date < PLAN_START || day.date > today) continue;
    const dayActs = acts.filter((a) => a.date === day.date);
    const d = daily.find((x) => x.date === day.date);
    const dayChecks = checks.filter((c) => c.date === day.date);
    if (!dayActs.length && !d && !dayChecks.length) continue;
    const main = [...dayActs].sort((a, b) => (b.distanceKm ?? 0) - (a.distanceKm ?? 0) || (b.durationMin ?? 0) - (a.durationMin ?? 0))[0];
    const durationMin = dayActs.reduce((s, a) => s + (a.durationMin ?? 0), 0);
    const status = day.status;
    const doneVsPlan =
      status === "done" ? "Yes" : status === "partial" ? "Partial" : status === "swapped" ? "Swapped" : status === "skipped" ? "Skipped" : null;
    tracker.push({
      date: day.date,
      cToJ: [
        dayActs.length ? dayActs.map(activityText).join(" + ") : null,
        durationMin ? Math.round(durationMin * 60) / 86400 : null,
        main?.distanceKm ?? null,
        main ? pace(main) : null,
        main?.avgHr ?? null,
        main?.maxHr ?? null,
        main?.trainingEffectAerobic ?? null,
        main?.trainingLoad ?? null,
      ],
      kToR: [
        d?.readiness ?? null,
        d?.hrv ?? null,
        d?.sleepHours != null ? d.sleepHours / 24 : null,
        d?.sleepScore ?? null,
        d?.restingHr ?? null,
        d?.acuteLoad ?? null,
        d?.weightKg ?? null,
        d?.bodyFatPct ?? null,
      ],
      doneVsPlan,
      check: dayChecks.length ? `Plan check: ${dayChecks.map((c) => `${c.reason}${c.source === "lyfta" ? " (Lyfta)" : ""}`).join(" · ")}` : null,
    });
  }
  const food: FoodRow[] = foods
    .filter((f) => f.date >= PLAN_START && f.date <= today)
    .map((f) => ({
      date: f.date,
      time: f.time,
      meal: cap(f.mealType),
      foods: f.portions ? `${f.foods} (${f.portions})` : f.foods,
      kcal: f.kcal,
      proteinG: f.proteinG,
      carbsG: f.carbsG,
      fatG: f.fatG,
      confidence: cap(f.confidence),
      note: f.note ?? "",
    }));
  return { secret, tracker, food };
}

export function sheetConfigured(): boolean {
  return Boolean(process.env.SHEET_WEBHOOK_URL?.trim() && process.env.SHEET_WEBHOOK_SECRET?.trim());
}

export async function readSheetStatus(db: DB) {
  const status = await readIntegrationStatus(db, "sheet");
  const configured = sheetConfigured();
  return { configured, ...status, lastError: configured ? status.lastError : "Google Sheet not connected yet" };
}

export async function pushToSheet(db: DB) {
  if (!sheetConfigured()) return readSheetStatus(db);
  await writeIntegrationStatus(db, "sheet", { attempt: true });
  try {
    const payload = await buildSheetPayload(db, process.env.SHEET_WEBHOOK_SECRET!.trim());
    const res = await fetch(process.env.SHEET_WEBHOOK_URL!.trim(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      redirect: "follow",
    });
    const text = await res.text();
    let json: { ok?: boolean; error?: string; trackerUpdated?: number; foodAdded?: number; foodUpdated?: number } = {};
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error("The sheet script did not answer with JSON. Check the web app URL and that access is 'Anyone'.");
    }
    if (!res.ok || !json.ok) throw new Error(json.error || `Sheet script answered ${res.status}.`);
    await writeIntegrationStatus(db, "sheet", {
      success: true,
      summary: `${json.trackerUpdated ?? 0} tracker rows updated, ${json.foodAdded ?? 0} meals added, ${json.foodUpdated ?? 0} meals updated in Food Log`,
    });
  } catch (error) {
    await writeIntegrationStatus(db, "sheet", { error: error instanceof Error ? error.message : "Sheet update failed." });
  }
  return readSheetStatus(db);
}
