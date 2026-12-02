import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { openDatabase } from "../lib/db";
import { parseCsv, toCsv } from "../lib/csv";
import { applyBundledSheet } from "../lib/boot";
import { applyImport, createFood, foodTotals, getPlanDay, listActivities, swapPlanDays, updatePlanDay } from "../lib/repo";
import { bundleFromSheetExport } from "../lib/sheet-import";
import { checkPasscode, signSession, verifySession } from "../lib/auth";

const dirs: string[] = [];

async function tempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "b2b-"));
  dirs.push(dir);
  return openDatabase(path.join(dir, "training.db"));
}

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("repository", async () => {
  it("seeds the plan, then the sheet replaces it with his edits and the November history", async () => {
    const db = await tempDb();
    await applyBundledSheet(db);
    const today = await getPlanDay(db, "2026-12-02");
    expect(today?.title.toLowerCase()).toContain("shoulders");
    expect(today?.title.toLowerCase()).toContain("treadmill");
    expect(today?.detail.toLowerCase()).not.toContain("chest & triceps");
    expect((await getPlanDay(db, "2026-11-30"))?.status).toBe("done");
    expect((await getPlanDay(db, "2026-12-01"))?.sessionType).toBe("rest");
    expect((await getPlanDay(db, "2026-12-01"))?.status).toBe("swapped");
    const history = await db.prepare("SELECT COUNT(*) AS n FROM plan_days WHERE week = 0").get() as { n: number };
    expect(history.n).toBe(8);
    const activities = await listActivities(db, "2026-11-22", "2026-12-01");
    expect(activities.length).toBe(9);
    const opening = await db.prepare("SELECT weight_kg, body_fat_pct FROM body_measures WHERE date = '2026-12-01'").get() as {
      weight_kg: number;
      body_fat_pct: number;
    };
    expect(opening).toEqual({ weight_kg: 93.1, body_fat_pct: 31 });
    const race = await getPlanDay(db, "2027-01-24");
    expect(race?.title).toContain("Burj2Burj");
    expect(race?.startTime).toBe("06:30");
  });

  it("sums a day's food against the plate", async () => {
    const db = await tempDb();
    await createFood(db, {
      date: "2026-12-02",
      time: "07:30",
      mealType: "breakfast",
      foods: "Eggs and rice",
      kcal: 500,
      proteinG: 35,
      carbsG: 40,
      fatG: 18,
    });
    await createFood(db, {
      date: "2026-12-02",
      time: "12:30",
      mealType: "lunch",
      foods: "Chicken, rice, dates",
      kcal: 700,
      proteinG: 45,
      carbsG: 80,
      fatG: 15,
    });
    expect(await foodTotals(db, "2026-12-02")).toEqual({ kcal: 1200, proteinG: 80, carbsG: 120, fatG: 33 });
  });

  it("swaps two sessions and can mark a day done", async () => {
    const db = await tempDb();
    await applyBundledSheet(db);
    await swapPlanDays(db, "2026-12-06", "2026-12-08");
    expect((await getPlanDay(db, "2026-12-06"))?.km).toBe(6);
    expect((await getPlanDay(db, "2026-12-08"))?.km).toBe(10);
    const done = await updatePlanDay(db, "2026-12-02", { status: "done" });
    expect(done.status).toBe("done");
    const log = await db.prepare("SELECT adherence FROM daily_logs WHERE date = '2026-12-02'").get() as { adherence: string };
    expect(log.adherence).toBe("done");
  });

  it("imports a sheet export idempotently", async () => {
    const db = await tempDb();
    const csv = [
      "Date,Activity,Duration,Distance,Pace,Avg HR,Training Effect,Anaerobic,Load,Readiness,HRV,Sleep,Resting HR,Acute Load,Weight,Body Fat,Done vs plan,Coach note",
      "2026-12-01,Easy run,48:20,6.02,8:02,142,3.1,0.2,45,72,41,7.2,58,120,93.1,31,done,Solid first run",
    ].join("\n");
    const bundle = bundleFromSheetExport({
      ranges: [{ sheet: "Daily Tracker", csv }],
    });
    expect(bundle?.activities).toHaveLength(1);
    await applyImport(db, bundle!);
    await applyImport(db, {
      ...bundle!,
      activities: [{ ...bundle!.activities[0], distanceKm: 6.1 }],
    });
    const activities = await listActivities(db, "2026-12-01", "2026-12-01");
    expect(activities).toHaveLength(1);
    expect(activities[0].distanceKm).toBe(6.1);
    expect(activities[0].paceSecPerKm).toBe(8 * 60 + 2);
    expect(activities[0].avgHr).toBe(142);
    expect((await getPlanDay(db, "2026-12-01"))?.status).toBe("done");
    const daily = await db.prepare("SELECT readiness, hrv, coach_note, weight_kg FROM daily_logs WHERE date = '2026-12-01'").get() as {
      readiness: number;
      hrv: number;
      coach_note: string;
      weight_kg: number;
    };
    expect(daily).toMatchObject({ readiness: 72, hrv: 41, coach_note: "Solid first run", weight_kg: 93.1 });
  });
});

describe("csv and auth", async () => {
  it("round-trips quotes", async () => {
    const csv = toCsv(["note"], [['He said "go", then stopped']]);
    expect(parseCsv(csv)[1][0]).toBe('He said "go", then stopped');
  });

  it("accepts the passcode and a signed session", async () => {
    process.env.APP_PASSCODE = "test-pass";
    process.env.SESSION_SECRET = "test-secret-test-secret";
    expect(checkPasscode("test-pass")).toBe(true);
    expect(checkPasscode("nope")).toBe(false);
    const { token } = signSession(Date.parse("2026-12-02T00:00:00Z"));
    expect(verifySession(token, Date.parse("2026-12-02T00:00:00Z"))).toBe(true);
    expect(verifySession(`${token}x`, Date.parse("2026-12-02T00:00:00Z"))).toBe(false);
  });
});
