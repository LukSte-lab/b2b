import { describe, expect, it } from "vitest";
import { expand, fromD1, type D1Like, type D1Prepared } from "../lib/sql";
import { tokenInsertSql } from "../lib/garmin/token-sql";
import { activityFromConnect, weightKg } from "../lib/garmin/connect";
import { syncCatchup, workerSyncSlice } from "../lib/garmin/slice";

describe("sql binds", () => {
  it("turns named parameters into positional binds", () => {
    const bound = expand("UPDATE plan_days SET title = @title WHERE date = @date", [{ title: "Rest", date: "2026-12-01" }]);
    expect(bound.sql).toBe("UPDATE plan_days SET title = ? WHERE date = ?");
    expect(bound.params).toEqual(["Rest", "2026-12-01"]);
  });

  it("reads through a D1-shaped binding", async () => {
    const seen: { sql: string; params: unknown[] }[] = [];
    const prepared = {
      params: [] as unknown[],
      bind(...values: unknown[]) {
        this.params = values;
        return this;
      },
      async first() {
        seen.push({ sql: "SELECT json FROM profile WHERE id = ?", params: this.params });
        return { json: "{\"name\":\"Slobodan\"}" };
      },
      async all() {
        return { results: [] };
      },
      async run() {
        return { meta: { changes: 1 } };
      },
    };
    const d1: D1Like = {
      prepare() {
        return prepared as D1Prepared;
      },
      async exec() {
        return undefined;
      },
    };
    const row = (await fromD1(d1).prepare("SELECT json FROM profile WHERE id = ?").get(1)) as { json: string };
    expect(row.json).toContain("Slobodan");
    expect(seen[0].params).toEqual([1]);
  });
});

describe("worker garmin slice", () => {
  it("backfills one day at a time, then refreshes yesterday and today together", () => {
    expect(workerSyncSlice("2026-12-02", null)).toEqual({
      since: "2026-11-22",
      dates: ["2026-11-22"],
      nextCursor: "2026-11-22",
      caughtUp: false,
    });
    expect(workerSyncSlice("2026-12-02", "2026-11-22")).toEqual({
      since: "2026-11-23",
      dates: ["2026-11-23"],
      nextCursor: "2026-11-23",
      caughtUp: false,
    });
    expect(workerSyncSlice("2026-12-02", "2026-11-30")).toEqual({
      since: "2026-12-01",
      dates: ["2026-12-01", "2026-12-02"],
      nextCursor: "2026-12-02",
      caughtUp: true,
    });
    expect(workerSyncSlice("2026-12-02", "2026-12-02").dates).toEqual(["2026-12-01", "2026-12-02"]);
    expect(syncCatchup("2026-12-02", "2026-11-22")).toEqual({ done: 1, total: 11 });
    expect(syncCatchup("2026-12-02", null)).toEqual({ done: 0, total: 11 });
  });

  it("maps a connect activity and stores weight in kilograms", () => {
    const activity = activityFromConnect({
      activityId: 9001,
      activityName: "Dubai Running",
      activityType: { typeKey: "running" },
      startTimeLocal: "2026-11-22 06:12:00",
      duration: 4230,
      distance: 10410,
      averageHR: 158,
      maxHR: 181,
      averageSpeed: 2.463,
      calories: 812,
      aerobicTrainingEffect: 4.6,
      anaerobicTrainingEffect: 0.1,
      activityTrainingLoad: 148,
    });
    expect(activity).toMatchObject({ id: "9001", date: "2026-11-22", typeKey: "running", distanceM: 10410 });
    expect(weightKg(93100)).toBe(93.1);
    expect(weightKg(93.1)).toBe(93.1);
  });

  it("writes a token insert without turning the token into a second statement", () => {
    const sql = tokenInsertSql(
      JSON.stringify({ di_token: "access.token", di_refresh_token: "refresh'quote", di_client_id: "client-id" }),
    );
    expect(sql.startsWith("INSERT INTO garmin_tokens")).toBe(true);
    expect(sql.match(/;/g)).toHaveLength(1);
    expect(sql).toContain("refresh''quote");
    expect(sql).not.toMatch(/@/);
  });
});
