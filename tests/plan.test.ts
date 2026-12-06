import { describe, expect, it } from "vitest";
import { ATHLETE } from "../lib/athlete";
import { dubaiToday, weekdayName } from "../lib/dates";
import { fatGrams, macrosFor } from "../lib/macros";
import { buildPlan } from "../lib/plan";
import { adherence, weeklyKm } from "../lib/progress";
import type { Activity } from "../lib/types";

describe("plan", () => {
  const days = buildPlan();

  it("covers the eight weeks from 30 Nov 2026 to race day", () => {
    expect(days).toHaveLength(56);
    expect(days[0].date).toBe("2026-11-30");
    expect(days[0].weekday).toBe("Monday");
    expect(days[0].sessionType).toBe("long_run");
    expect(days.at(-1)?.date).toBe("2027-01-24");
    expect(days.at(-1)?.sessionType).toBe("race");
    expect(days.at(-1)?.km).toBe(21.1);
    expect(days.at(-1)?.startTime).toBe("06:30");
    expect(weekdayName("2026-12-02")).toBe("Wednesday");
    expect(weekdayName("2027-01-24")).toBe("Sunday");
  });

  it("keeps Sunday as rest, race week Monday easy/rest, and Saturday 23 Jan off the bike", () => {
    const sundays = days.filter((day) => day.weekday === "Sunday");
    expect(sundays).toHaveLength(8);
    expect(sundays.filter((day) => day.date !== "2027-01-24").every((day) => day.sessionType === "rest")).toBe(true);
    expect(days.find((day) => day.date === "2027-01-24")?.sessionType).toBe("race");
    const mondays = days.filter((day) => day.weekday === "Monday");
    expect(mondays).toHaveLength(8);
    expect(mondays.at(-1)?.date).toBe("2027-01-18");
    expect(mondays.at(-1)?.sessionType).toBe("rest");
    expect(
      mondays.slice(0, 7).every((day) => day.sessionType === "long_run" || day.sessionType === "rehearsal"),
    ).toBe(true);
    const raceEve = days.find((day) => day.date === "2027-01-23");
    expect(raceEve?.sessionType).toBe("rest");
    expect(raceEve?.dayType).toBe("load");
    expect(days.find((day) => day.date === "2027-01-22")?.dayType).toBe("load");
  });

  it("builds the agreed weekly kilometres", () => {
    const totals = weeklyKm(days, []).map((week) => week.plannedKm);
    expect(totals).toEqual([23, 26, 29, 32, 34, 30, 21, 29.1]);
  });

  it("caps easy running at 148 and puts rehearsals on the race clock", () => {
    const easy = days.filter((day) => day.sessionType === "easy_run");
    expect(easy.every((day) => day.targetHr === "< 148 bpm")).toBe(true);
    expect(easy.every((day) => day.startTime === "06:00")).toBe(true);
    const rehearsals = days.filter((day) => day.sessionType === "rehearsal" || day.sessionType === "shakeout");
    expect(rehearsals.every((day) => day.startTime === "06:30")).toBe(true);
  });

  it("uses the macro plate from the brief", () => {
    expect(macrosFor("rest")).toMatchObject({ kcal: 2050, carbsG: 190, proteinG: 160, fatG: 72 });
    expect(macrosFor("train")).toMatchObject({ kcal: 2300, carbsG: 240, proteinG: 160, fatG: 78 });
    expect(macrosFor("ride")).toMatchObject({ kcal: 2350, carbsG: 270, proteinG: 160, fatG: 70 });
    expect(macrosFor("long")).toMatchObject({ kcal: 2600, carbsMin: 340, carbsMax: 360, proteinG: 160, fatG: 62 });
    expect(macrosFor("load")).toMatchObject({ kcal: 3000, carbsMin: 470, carbsMax: 560, proteinG: 140, fatG: 42 });
    expect(fatGrams(2050, 190, 160)).toBe(72);
    const long = days.find((day) => day.date === "2026-11-30");
    expect(long?.kcal).toBe(2600);
    expect(days.find((day) => day.date === "2026-12-06")?.kcal).toBe(2050);
  });

  it("counts a past rest day and ignores a future day", () => {
    const report = adherence(days, "2026-12-07");
    expect(report).toEqual({ hit: 1, total: 8, pct: 13 });
  });

  it("adds only run kilometres to the week", () => {
    const run: Activity = {
      id: "a",
      date: "2026-12-01",
      kind: "run",
      name: "Easy",
      durationMin: 48,
      distanceKm: 6,
      paceSecPerKm: 480,
      avgHr: 142,
      maxHr: 150,
      trainingEffectAerobic: 3,
      trainingEffectAnaerobic: 0,
      trainingLoad: 40,
      calories: null,
      notes: null,
      source: "manual",
      externalKey: null,
      createdAt: "",
      updatedAt: "",
    };
    const ride: Activity = { ...run, id: "b", date: "2026-12-05", kind: "ride", distanceKm: 30 };
    const weeks = weeklyKm(days, [run, ride]);
    expect(weeks[0].actualKm).toBe(6);
  });

  it("knows Dubai's calendar date", () => {
    expect(dubaiToday(new Date("2026-12-01T20:30:00Z"))).toBe("2026-12-02");
    expect(dubaiToday(new Date("2026-12-01T19:30:00Z"))).toBe("2026-12-01");
    expect(ATHLETE.timezone).toBe("Asia/Dubai");
  });
});
