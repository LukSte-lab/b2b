import { spawnSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { applyBundledSheet } from "../lib/boot";
import { openDatabase } from "../lib/db";
import { applyGarminPull, syncWindow } from "../lib/garmin/sync";
import { judgePlanStatus } from "../lib/garmin/match";
import { kindFromTypeKey, paceFromSpeed } from "../lib/garmin/types";
import { createActivity, getPlanDay, listActivities, listBody, listDaily } from "../lib/repo";

const dirs: string[] = [];

async function tempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "b2b-garmin-"));
  dirs.push(dir);
  return openDatabase(path.join(dir, "training.db"));
}

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("garmin mapping", async () => {
  it("maps sports and pace", async () => {
    expect(kindFromTypeKey("treadmill_running")).toBe("run");
    expect(kindFromTypeKey("road_biking")).toBe("ride");
    expect(kindFromTypeKey("strength_training")).toBe("gym");
    expect(kindFromTypeKey("hiking")).toBe("hike");
    expect(paceFromSpeed(2.5, "run")).toBe(400);
    expect(paceFromSpeed(8, "ride")).toBeNull();
  });

  it("asks wellness only for recent days after the first success", async () => {
    const first = syncWindow("2026-12-02", null);
    expect(first.since).toBe("2026-11-22");
    expect(first.wellnessDates[0]).toBe("2026-11-22");
    expect(first.wellnessDates.at(-1)).toBe("2026-12-02");
    const later = syncWindow("2026-12-20", "2026-12-20T01:00:00.000Z");
    expect(later.since).toBe("2026-12-17");
    expect(later.wellnessDates).toEqual(["2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]);
  });

  it("updates the sheet row instead of inserting a second activity", async () => {
    const db = await tempDb();
    await createActivity(db, {
      date: "2026-11-22",
      kind: "run",
      name: "Best effort run (day after a 30 km ride)",
      distanceKm: 10.41,
      durationMin: 70.5,
      source: "import",
      externalKey: "sheet:activity:2026-11-22",
    });
    const result = await applyGarminPull(db, {
      activities: [
        {
          id: "9001",
          name: "Dubai Running",
          typeKey: "running",
          date: "2026-11-22",
          durationSec: 4230,
          distanceM: 10410,
          avgHr: 158,
          maxHr: 181,
          speedMps: 2.463,
          calories: 812,
          aerobicTe: 4.6,
          anaerobicTe: 0.1,
          trainingLoad: 148,
        },
      ],
      wellness: [],
    });
    const rows = await listActivities(db, "2026-11-22", "2026-11-22");
    expect(rows).toHaveLength(1);
    expect(rows[0].externalKey).toBe("garmin:9001");
    expect(rows[0].avgHr).toBe(158);
    expect(rows[0].calories).toBe(812);
    expect(rows[0].name).toBe("Dubai Running");
    expect(result.matchedSheet).toBe(1);
    const again = await applyGarminPull(db, {
      activities: [
        {
          id: "9001",
          name: "Dubai Running",
          typeKey: "running",
          date: "2026-11-22",
          durationSec: 4230,
          distanceM: 10420,
          avgHr: 157,
          maxHr: 181,
          speedMps: 2.46,
          calories: 810,
          aerobicTe: 4.6,
          anaerobicTe: 0.1,
          trainingLoad: 148,
        },
      ],
      wellness: [],
    });
    expect(await listActivities(db, "2026-11-22", "2026-11-22")).toHaveLength(1);
    expect(again.matchedSheet).toBe(0);
    expect((await listActivities(db, "2026-11-22", "2026-11-22"))[0].distanceKm).toBe(10.42);
  });

  it("marks a gym-plus-run day partial, then done, and leaves a swapped rest day", async () => {
    const db = await tempDb();
    await applyBundledSheet(db);
    const gymOnly = await applyGarminPull(db, {
      activities: [
        {
          id: "1",
          name: "Strength",
          typeKey: "strength_training",
          date: "2026-12-02",
          durationSec: 3000,
          distanceM: null,
          avgHr: 100,
          maxHr: 130,
          speedMps: null,
          calories: 280,
          aerobicTe: 1.2,
          anaerobicTe: 2.0,
          trainingLoad: 40,
        },
      ],
      wellness: [
        {
          date: "2026-12-02",
          sleepHours: 7.5,
          sleepScore: 80,
          hrv: 36,
          readiness: 70,
          restingHr: 55,
          weightKg: 92.8,
          bodyFatPct: 30.8,
        },
      ],
    });
    // Garmin strength no longer decides gym completion; Lyfta does.
    expect((await getPlanDay(db, "2026-12-02"))?.status).toBe("planned");
    expect(gymOnly.markedPartial).toBe(0);
    expect((await listDaily(db)).find((row) => row.date === "2026-12-02")?.hrv).toBe(36);
    expect((await listBody(db)).filter((row) => row.date === "2026-12-02")).toHaveLength(1);

    await applyGarminPull(db, {
      activities: [
        {
          id: "2",
          name: "Treadmill",
          typeKey: "treadmill_running",
          date: "2026-12-02",
          durationSec: 1500,
          distanceM: 3000,
          avgHr: 140,
          maxHr: 148,
          speedMps: 2.2,
          calories: 220,
          aerobicTe: 2.4,
          anaerobicTe: 0,
          trainingLoad: 28,
        },
      ],
      wellness: [
        {
          date: "2026-12-02",
          sleepHours: 7.5,
          sleepScore: 80,
          hrv: 36,
          readiness: 71,
          restingHr: 55,
          weightKg: 92.7,
          bodyFatPct: 30.8,
        },
      ],
    });
    // Treadmill run done, but the gym part is only confirmed by Lyfta: partial.
    expect((await getPlanDay(db, "2026-12-02"))?.status).toBe("partial");
    expect(await listActivities(db, "2026-12-02", "2026-12-02")).toHaveLength(2);
    expect((await listBody(db)).filter((row) => row.date === "2026-12-02")).toHaveLength(1);
    expect((await listBody(db)).find((row) => row.date === "2026-12-02")?.weightKg).toBe(92.7);

    await applyGarminPull(db, {
      activities: [
        {
          id: "3",
          name: "Easy",
          typeKey: "running",
          date: "2026-12-01",
          durationSec: 1200,
          distanceM: 2000,
          avgHr: 130,
          maxHr: 140,
          speedMps: 2.4,
          calories: 150,
          aerobicTe: 2,
          anaerobicTe: 0,
          trainingLoad: 20,
        },
      ],
      wellness: [],
    });
    expect((await getPlanDay(db, "2026-12-01"))?.status).toBe("swapped");
  });

  it("does not call a short run a finished long run", async () => {
    const db = await tempDb();
    await applyBundledSheet(db);
    const day = await getPlanDay(db, "2026-12-06");
    expect(day?.km).toBe(10);
    const verdict = judgePlanStatus(day!, [
      {
        id: "x",
        date: "2026-12-06",
        kind: "run",
        name: "Shake",
        durationMin: 15,
        distanceKm: 2,
        paceSecPerKm: 450,
        avgHr: 140,
        maxHr: 150,
        trainingEffectAerobic: 2,
        trainingEffectAnaerobic: 0,
        trainingLoad: 10,
        calories: 100,
        notes: null,
        source: "garmin",
        externalKey: "garmin:x",
        createdAt: "",
        updatedAt: "",
      },
    ]);
    expect(verdict).toBe("partial");
  });
});

describe("garmin fetch script", async () => {
  it("refuses to run without credentials and does not print them", async () => {
    const result = spawnSync(
      "python3",
      ["scripts/garmin_fetch.py", "--since", "2026-11-22", "--until", "2026-12-02"],
      {
        encoding: "utf8",
        env: { PATH: process.env.PATH || "", GARMIN_EMAIL: "", GARMIN_PASSWORD: "" } as unknown as NodeJS.ProcessEnv,
      },
    );
    expect(result.status).toBe(2);
    const body = JSON.parse(result.stdout) as { error: string; message: string };
    expect(body.error).toBe("config");
    expect(body.message.toLowerCase()).toContain("not configured");
    expect(result.stdout).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  });
});
