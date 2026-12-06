import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { compareSnapshots, formatSafetyReport, type DbSnapshot } from "../lib/d1-safety";
import {
  clearPending,
  emptyOutbox,
  markDeleted,
  missingConfirmedMeals,
  rememberPending,
  toSnapshot,
  upsertSnapshot,
  type MealSnapshot,
} from "../lib/food-safety";
import { openDatabase } from "../lib/db";
import { createFood, deleteFood, getFood, listArchivedFood, listFood } from "../lib/repo";

const dirs: string[] = [];

async function tempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "b2b-safety-"));
  dirs.push(dir);
  return openDatabase(path.join(dir, "training.db"));
}

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function meal(partial: Partial<MealSnapshot> & Pick<MealSnapshot, "id" | "foods">): MealSnapshot {
  return toSnapshot({
    date: "2026-12-06",
    time: "08:00",
    mealType: "breakfast",
    portions: "2 eggs",
    kcal: 400,
    proteinG: 30,
    carbsG: 20,
    fatG: 20,
    confidence: "medium",
    note: "test",
    photoId: null,
    ...partial,
  });
}

describe("client meal snapshot", () => {
  it("restores a confirmed meal that vanished from the server, but not one the user deleted", () => {
    const breakfast = meal({ id: "b1", foods: "Oats and dates" });
    const snack = meal({ id: "s1", foods: "Yogurt", mealType: "snack", time: "15:39" });
    const snapshot = upsertSnapshot([], [breakfast, snack]);
    const server = [snack];
    expect(missingConfirmedMeals(server, snapshot, []).map((row) => row.id)).toEqual(["b1"]);
    const afterDelete = markDeleted({ snapshot, outbox: emptyOutbox() }, "b1");
    expect(missingConfirmedMeals(server, afterDelete.snapshot, afterDelete.outbox.deletedIds)).toEqual([]);
  });

  it("keeps a pending outbox item until the server confirms it", () => {
    const draft = meal({ id: "local-1", foods: "Pending breakfast" });
    const outbox = rememberPending(emptyOutbox(), draft);
    expect(outbox.pending).toHaveLength(1);
    expect(clearPending(outbox, "local-1").pending).toHaveLength(0);
  });
});

describe("D1 deploy safety compare", () => {
  const before: DbSnapshot = {
    takenAt: "2026-12-06T10:00:00Z",
    tables: [
      { name: "food_logs", count: 14, keys: ["m1", "m2", "m3"] },
      { name: "plan_days", count: 56, keys: ["2026-12-06", "2026-12-07"] },
      { name: "photos", count: 7, keys: [] },
      { name: "garmin_tokens", count: 1, keys: [] },
    ],
    latest: {},
  };

  it("passes when counts hold and no keys vanish, even if new rows appear", () => {
    const after: DbSnapshot = {
      takenAt: "2026-12-06T10:05:00Z",
      tables: [
        { name: "food_logs", count: 15, keys: ["m1", "m2", "m3", "m4"] },
        { name: "plan_days", count: 56, keys: ["2026-12-06", "2026-12-07"] },
        { name: "photos", count: 7, keys: [] },
        { name: "garmin_tokens", count: 1, keys: [] },
      ],
      latest: {},
    };
    const diff = compareSnapshots(before, after);
    expect(diff.ok).toBe(true);
    expect(formatSafetyReport(diff)).toContain("passed");
  });

  it("fails loudly when a meal row disappears", () => {
    const after: DbSnapshot = {
      takenAt: "2026-12-06T10:05:00Z",
      tables: [
        { name: "food_logs", count: 13, keys: ["m1", "m3"] },
        { name: "plan_days", count: 56, keys: ["2026-12-06", "2026-12-07"] },
        { name: "photos", count: 7, keys: [] },
        { name: "garmin_tokens", count: 1, keys: [] },
      ],
      latest: {},
    };
    const diff = compareSnapshots(before, after);
    expect(diff.ok).toBe(false);
    expect(diff.vanished).toEqual([{ table: "food_logs", keys: ["m2"] }]);
    expect(diff.countDrops[0]).toMatchObject({ table: "food_logs", before: 14, after: 13 });
    expect(formatSafetyReport(diff)).toContain("FAILED");
    expect(formatSafetyReport(diff)).toContain("m2");
  });
});

describe("archived food deletes", () => {
  it("copies a meal into the archive so it can be restored after a delete", async () => {
    const db = await tempDb();
    const saved = await createFood(db, {
      date: "2026-12-06",
      time: "08:15",
      mealType: "breakfast",
      foods: "Oats, dates and laban",
      portions: "oats (80 g), dates (4), laban (200 ml)",
      kcal: 520,
      proteinG: 22,
      carbsG: 80,
      fatG: 12,
      confidence: "medium",
      note: "Sunday breakfast",
    });
    await deleteFood(db, saved.id);
    expect(await getFood(db, saved.id)).toBeNull();
    expect(await listFood(db, "2026-12-06")).toHaveLength(0);
    const archived = await listArchivedFood(db);
    expect(archived).toHaveLength(1);
    expect(archived[0].id).toBe(saved.id);
    expect(archived[0].foods).toBe("Oats, dates and laban");
    expect(archived[0].kcal).toBe(520);
    expect(archived[0].deletedAt).toBeTruthy();
  });
});
