import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { openDatabase } from "../lib/db";
import { plateOnTarget, weeklyNutrition, withinTenPercent } from "../lib/nutrition";
import { applyImport, listFood } from "../lib/repo";
import { bundleFromSections } from "../lib/sheet-import";
import type { FoodLog, PlanDay } from "../lib/types";

const dirs: string[] = [];

async function tempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "b2b-food-"));
  dirs.push(dir);
  return openDatabase(path.join(dir, "training.db"));
}

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function day(partial: Partial<PlanDay> & Pick<PlanDay, "date" | "week">): PlanDay {
  return {
    weekday: "Monday",
    sessionType: "gym_light",
    title: "Gym",
    detail: "",
    km: null,
    targetHr: null,
    durationMin: null,
    startTime: "06:00",
    kcal: 2300,
    proteinG: 160,
    carbsG: 240,
    carbsMin: 240,
    carbsMax: 240,
    fatG: 78,
    fuelling: "",
    dayType: "train",
    status: "planned",
    swapNote: null,
    edited: false,
    ...partial,
  };
}

describe("plate comparison", async () => {
  it("treats fat as the calories left after carbs and protein, and allows 10%", async () => {
    expect(withinTenPercent(2200, 2300)).toBe(true);
    expect(withinTenPercent(2000, 2300)).toBe(false);
    expect(plateOnTarget({ kcal: 2200, proteinG: 153, carbsG: 240, fatG: 72 }, { kcal: 2300, proteinG: 160, carbsG: 240, fatG: 78 })).toBe(true);
    expect(plateOnTarget({ kcal: 400, proteinG: 20, carbsG: 40, fatG: 12 }, { kcal: 2050, proteinG: 160, carbsG: 190, fatG: 72 })).toBe(false);
  });

  it("counts a week only through today", async () => {
    const plan = [
      day({ date: "2026-11-30", week: 1 }),
      day({ date: "2026-12-01", week: 1, kcal: 2050, proteinG: 160, carbsG: 190, fatG: 72, dayType: "rest", sessionType: "rest" }),
      day({ date: "2026-12-02", week: 1 }),
      day({ date: "2026-12-03", week: 1 }),
    ];
    const onPlate = { kcal: 2200, proteinG: 153, carbsG: 240, fatG: 72 };
    const meals = [
      meal("2026-11-30", onPlate),
      meal("2026-12-02", onPlate),
    ];
    const weeks = weeklyNutrition(plan, meals, "2026-12-02");
    expect(weeks[0]).toMatchObject({ week: 1, days: 3, onTarget: 2, pct: 67 });
    expect(weeks[1].days).toBe(0);
  });
});

describe("food log import", async () => {
  it("upserts a Food Log row by date, time, and meal", async () => {
    const csv = [
      "Date,Time,Meal,Foods & portions,kcal,Protein,Carbs,Fat,Confidence,Note",
      "\"Wed, 2 Dec 2026\",7:10,Breakfast,\"Eggs, 2; rice 150 g\",520,28,62,16,high,Example",
      "2026-12-02,07:10,Breakfast,\"Eggs, 2; rice 180 g\",560,32,70,16,high,Example updated",
    ].join("\n");
    const bundle = bundleFromSections([{ sheet: "Food Log", csv }]);
    expect(bundle.food).toHaveLength(2);
    expect(bundle.food[0].externalKey).toBe(bundle.food[1].externalKey);
    expect(bundle.food[0].mealType).toBe("breakfast");
    expect(bundle.food[0].time).toBe("07:10");
    const db = await tempDb();
    await applyImport(db, bundle);
    const rows = await listFood(db, "2026-12-02");
    expect(rows).toHaveLength(1);
    expect(rows[0].kcal).toBe(560);
    expect(rows[0].foods).toContain("180 g");
    expect(rows[0].note).toBe("Example updated");
  });
});

function meal(date: string, totals: { kcal: number; proteinG: number; carbsG: number; fatG: number }): FoodLog {
  return {
    id: date,
    date,
    time: "08:00",
    mealType: "breakfast",
    foods: "example",
    portions: null,
    ...totals,
    confidence: "high",
    note: "Example",
    photoId: null,
    externalKey: null,
    createdAt: "",
    updatedAt: "",
  };
}
