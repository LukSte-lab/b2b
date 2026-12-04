import fs from "fs";
import { describe, expect, it } from "vitest";
import { openDatabase } from "../lib/db";
import { dubaiDateOf, parseLyftaWorkouts, saveLyftaWorkouts } from "../lib/lyfta/sync";
import { reconcilePlan, listChecks } from "../lib/checks-store";
import { applyBundledSheet } from "../lib/boot";
import { getPlanDay, updatePlanDay } from "../lib/repo";

describe("lyfta", () => {
  it("parses the sandbox shape and converts UTC to Dubai dates", () => {
    const payload = JSON.parse(fs.readFileSync("/tmp/lyfta-sandbox.json", "utf8"));
    const { workouts } = parseLyftaWorkouts(payload);
    expect(workouts).toHaveLength(2);
    expect(workouts[0].exercises[0].name).toBe("Bench Press");
    expect(workouts[0].sets).toBe(2);
    expect(dubaiDateOf("2026-12-03T21:30:00.000Z")).toBe("2026-12-04");
    expect(dubaiDateOf("2026-12-03 10:00:00")).toBe("2026-12-03");
    expect(dubaiDateOf("2026-12-04 10:52:49")).toBe("2026-12-04");
  });

  it("counts logged sets even when is_completed is false, as older Lyfta workouts do", () => {
    const { workouts } = parseLyftaWorkouts({
      status: true,
      count: 1,
      total_pages: 1,
      workouts: [
        {
          id: 1,
          title: "Grudi / Triceps",
          workout_perform_date: "2026-11-30 14:39:34",
          total_volume: 1000,
          workout_duration: "01:25:00",
          exercises: [
            {
              excercise_name: "Smith Bench Press",
              exercise_type: "weight_reps",
              sets: [
                { weight: "20.000", reps: "12", is_completed: false },
                { weight: "40.000", reps: "8", is_completed: false },
              ],
            },
          ],
        },
      ],
    });
    expect(workouts).toHaveLength(1);
    expect(workouts[0].date).toBe("2026-11-30");
    expect(workouts[0].sets).toBe(2);
    expect(workouts[0].exercises[0].name).toBe("Smith Bench Press");
    expect(workouts[0].exercises[0].bestWeight).toBe(40);
    expect(workouts[0].exercises[0].bestReps).toBe(8);
  });

  it("marks the 2 Dec gym done from Lyfta", async () => {
    const db = await openDatabase(fs.mkdtempSync("/tmp/b2b-lyfta-") + "/t.db");
    await applyBundledSheet(db);
    await updatePlanDay(db, "2026-12-02", { status: "planned" });
    await saveLyftaWorkouts(db, [
      { id: "x", date: "2026-12-02", title: "Shoulders & biceps", exercises: [{ name: "Lateral raise", sets: 3, bestWeight: 8, bestReps: 12 }], volume: 500, sets: 3 },
    ]);
    await reconcilePlan(db, "2026-12-04");
    const checks = await listChecks(db);
    expect(checks.find((c) => c.date === "2026-12-02" && c.source === "lyfta")?.verdict).toBe("done");
    expect((await getPlanDay(db, "2026-12-02"))?.status).toBe("partial"); // treadmill part not logged
  });
});
