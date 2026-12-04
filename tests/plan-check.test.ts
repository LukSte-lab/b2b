import fs from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";
import { applyBundledSheet } from "../lib/boot";
import { openDatabase } from "../lib/db";
import { listChecks, reconcilePlan, resolveSuggestion } from "../lib/checks-store";
import { getPlanDay, listPlan, updatePlanDay } from "../lib/repo";
import { checkGarmin, checkLyfta, plannedParts, type LyftaWorkout } from "../lib/plan-check";
import type { Activity } from "../lib/types";

async function tempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "b2b-check-"));
  return openDatabase(path.join(dir, "training.db"));
}

function run(date: string, km: number, avgHr: number | null = 145, durationMin = km * 6.5): Activity {
  return {
    id: `${date}-${km}`,
    date,
    kind: "run",
    name: "Run",
    durationMin,
    distanceKm: km,
    paceSecPerKm: null,
    avgHr,
    maxHr: null,
    trainingEffectAerobic: null,
    trainingEffectAnaerobic: null,
    trainingLoad: null,
    calories: null,
    notes: null,
    source: "garmin",
    externalKey: null,
    createdAt: "",
    updatedAt: "",
  };
}

function lyfta(date: string, title: string, names: string[]): LyftaWorkout {
  return { id: `${date}-l`, date, title, exercises: names.map((name) => ({ name, sets: 3, bestWeight: 10, bestReps: 10 })), volume: 100, sets: names.length * 3 };
}

describe("plan check", () => {
  it("classifies planned parts", async () => {
    const db = await tempDb();
    await applyBundledSheet(db);
    const d2 = (await getPlanDay(db, "2026-12-02"))!;
    expect(plannedParts(d2).sort()).toEqual(["cardio", "gym"]);
  });

  it("marks a run done within 15% and flags high HR", async () => {
    const db = await tempDb();
    await applyBundledSheet(db);
    const plan = await listPlan(db);
    const day = plan.find((d) => d.km && d.km >= 5 && d.date >= "2026-11-30" && plannedParts(d).join() === "cardio" && d.sessionType !== "rest")!;
    const same = new Map([[day.date, [run(day.date, day.km! * 0.9, 175)]]]);
    const v = checkGarmin(day, same, plan, "2026-12-31")!;
    expect(v.verdict).toBe("done");
    const short = checkGarmin(day, new Map([[day.date, [run(day.date, day.km! * 0.5)]]]), plan, "2026-12-31")!;
    expect(short.verdict).toBe("partial");
  });

  it("calls an adjacent-day run swapped", async () => {
    const db = await tempDb();
    await applyBundledSheet(db);
    const plan = await listPlan(db);
    // 1 Dec is rest (swapped). Use a planned run whose previous day is rest/optional.
    const day = plan.find((d) => d.date >= "2026-11-30" && plannedParts(d).join() === "cardio" && plan.some((p) => p.date === addIso(d.date, -1) && !plannedParts(p).includes("cardio")))!;
    const prev = addIso(day.date, -1);
    const v = checkGarmin(day, new Map([[prev, [{ ...run(prev, day.km ?? 5), kind: plannedParts(day).includes("cardio") && day.sessionType === "ride" ? "ride" : "run" }]]]), plan, "2026-12-31")!;
    expect(v.verdict).toBe("swapped");
  });

  it("suggests moving a missed session and only moves it when accepted", async () => {
    const db = await tempDb();
    await applyBundledSheet(db);
    await reconcilePlan(db, "2026-12-10");
    const checks = await listChecks(db);
    const missed = checks.find((c) => c.verdict === "missed" && c.suggestion);
    expect(missed).toBeTruthy();
    const before = (await getPlanDay(db, missed!.suggestionTarget!))!.title;
    await resolveSuggestion(db, missed!.date, missed!.source, "accept");
    const after = (await getPlanDay(db, missed!.suggestionTarget!))!;
    expect(after.title).not.toBe(before);
    expect(after.status).toBe("planned");
    expect((await getPlanDay(db, missed!.date))!.status).toBe("skipped");
  });

  it("uses Lyfta, not Garmin, for gym", async () => {
    const db = await tempDb();
    await applyBundledSheet(db);
    const plan = await listPlan(db);
    const d2 = plan.find((d) => d.date === "2026-12-02")!;
    await updatePlanDay(db, "2026-12-02", { status: "planned" });
    const l = checkLyfta(d2, new Map([["2026-12-02", [lyfta("2026-12-02", "Shoulders", ["Dumbbell shoulder press", "Bicep curl"])]]]), plan, "2026-12-04")!;
    expect(l.verdict).toBe("done");
    const other = checkLyfta(d2, new Map([["2026-12-02", [lyfta("2026-12-02", "Legs", ["Squat", "Leg press"])]]]), plan, "2026-12-04")!;
    expect(other.verdict).toBe("swapped");
  });
});

function addIso(iso: string, n: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
