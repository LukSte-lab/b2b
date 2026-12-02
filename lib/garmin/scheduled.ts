import { fromD1, type D1Like } from "../sql";
import { executeGarminSync } from "./job";

export type ScheduledEnv = {
  DB: D1Like;
} & Record<string, unknown>;

/** Cron entry. Copies Worker secrets onto process.env, then runs one Garmin slice. */
export async function runScheduledGarmin(env: ScheduledEnv): Promise<void> {
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === "string") process.env[key] = value;
  }
  await executeGarminSync(fromD1(env.DB));
}
