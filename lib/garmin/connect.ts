import { addDays } from "../dates";
import type { DB } from "../db";
import { applyGarminPull } from "./sync";
import { GarminSyncError, type GarminActivity, type GarminClient, type GarminPull, type GarminWellness, type SyncResult } from "./types";

const HISTORY_START = "2026-11-22";
const CONNECT = "https://connectapi.garmin.com";
const TOKEN_URL = "https://diauth.garmin.com/di-oauth2-service/oauth/token";

const NATIVE_HEADERS: Record<string, string> = {
  "User-Agent": "GCM-Android-5.23",
  "X-Garmin-User-Agent":
    "com.garmin.android.apps.connectmobile/5.23; ; Google/sdk_gphone64_arm64/google; Android/33; Dalvik/2.1.0",
  "X-Garmin-Paired-App-Version": "10861",
  "X-Garmin-Client-Platform": "Android",
  "X-App-Ver": "10861",
  "X-Lang": "en",
  "X-GCExperience": "GC5",
  "Accept-Language": "en-US,en;q=0.9",
};

export type GarminTokens = {
  di_token: string;
  di_refresh_token: string;
  di_client_id: string;
  display_name?: string;
};

/**
 * One calendar day per cron run while catching up, then today and yesterday on
 * alternate hours. Workers Free allows 50 D1 queries and 50 subrequests per
 * invocation, which is not enough for the full history in one go.
 */
export function workerSyncSlice(today: string, cursor: string | null, hour: number): {
  since: string;
  dates: string[];
  nextCursor: string;
} {
  const backfilling = !cursor || cursor < today;
  if (backfilling) {
    const since = !cursor || cursor < HISTORY_START ? HISTORY_START : addDays(cursor, 1);
    const day = since > today ? today : since;
    return { since: day, dates: [day], nextCursor: day };
  }
  const day = hour % 2 === 0 ? today : addDays(today, -1);
  const since = day < HISTORY_START ? HISTORY_START : day;
  return { since, dates: [since], nextCursor: today };
}

export function num(value: unknown): number | null {
  if (value == null || value === "") return null;
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return null;
  return number;
}

export function weightKg(value: unknown): number | null {
  const grams = num(value);
  if (grams == null) return null;
  if (grams > 300) return Math.round((grams / 1000) * 100) / 100;
  return Math.round(grams * 100) / 100;
}

export function fatPct(value: unknown): number | null {
  const fat = num(value);
  if (fat == null) return null;
  if (fat > 0 && fat <= 1) return Math.round(fat * 1000) / 10;
  return Math.round(fat * 10) / 10;
}

export function activityFromConnect(raw: Record<string, unknown>): GarminActivity | null {
  const activityId = raw.activityId;
  const start = String(raw.startTimeLocal ?? "");
  if (activityId == null || start.length < 10) return null;
  const typeInfo = raw.activityType;
  const typeKey =
    typeInfo && typeof typeInfo === "object"
      ? String((typeInfo as { typeKey?: string }).typeKey ?? "other")
      : String(typeInfo ?? "other");
  return {
    id: String(activityId),
    name: String(raw.activityName || typeKey || "Activity"),
    typeKey: typeKey || "other",
    date: start.slice(0, 10),
    durationSec: num(raw.duration ?? raw.elapsedDuration),
    distanceM: num(raw.distance),
    avgHr: num(raw.averageHR),
    maxHr: num(raw.maxHR),
    speedMps: num(raw.averageSpeed),
    calories: num(raw.calories),
    aerobicTe: num(raw.aerobicTrainingEffect),
    anaerobicTe: num(raw.anaerobicTrainingEffect),
    trainingLoad: num(raw.activityTrainingLoad),
  };
}

export function sleepFields(raw: unknown): { hours: number | null; score: number | null } {
  const dto = raw && typeof raw === "object" ? (raw as { dailySleepDTO?: Record<string, unknown> }).dailySleepDTO : undefined;
  if (!dto || typeof dto !== "object") return { hours: null, score: null };
  const seconds = num(dto.sleepTimeSeconds);
  const scores = dto.sleepScores as { overall?: { value?: unknown } | unknown } | undefined;
  const overall = scores && typeof scores === "object" ? scores.overall : undefined;
  const score =
    overall && typeof overall === "object" ? num((overall as { value?: unknown }).value) : num(overall);
  return { hours: seconds ? Math.round((seconds / 3600) * 100) / 100 : null, score };
}

export function hrvValue(raw: unknown): number | null {
  const summary = raw && typeof raw === "object" ? (raw as { hrvSummary?: Record<string, unknown> }).hrvSummary : undefined;
  if (!summary) return null;
  return num(summary.lastNightAvg ?? summary.weeklyAvg);
}

export function readinessValue(raw: unknown): number | null {
  const row = Array.isArray(raw) ? raw[0] : raw;
  if (!row || typeof row !== "object") return null;
  const record = row as Record<string, unknown>;
  return num(record.score ?? record.trainingReadinessScore);
}

export function restingHr(summary: unknown, rhr: unknown): number | null {
  if (summary && typeof summary === "object" && (summary as { restingHeartRate?: unknown }).restingHeartRate != null) {
    return num((summary as { restingHeartRate?: unknown }).restingHeartRate);
  }
  if (rhr && typeof rhr === "object") {
    const record = rhr as Record<string, unknown>;
    return num(record.restingHeartRate ?? record.value);
  }
  return null;
}

export function bodyByDate(raw: unknown): Record<string, { weightKg: number | null; bodyFatPct: number | null }> {
  const found: Record<string, { weightKg: number | null; bodyFatPct: number | null }> = {};
  let items: unknown[] = [];
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const record = raw as { dateWeightList?: unknown[]; bodyComposition?: unknown[] };
    items = record.dateWeightList || record.bodyComposition || [];
  } else if (Array.isArray(raw)) {
    items = raw;
  }
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const date = String(record.calendarDate ?? record.date ?? "").slice(0, 10);
    if (date.length !== 10) continue;
    found[date] = {
      weightKg: weightKg(record.weight ?? record.weightInGrams),
      bodyFatPct: fatPct(record.bodyFat ?? record.bodyFatPercentage),
    };
  }
  return found;
}

export function tokensFromRefresh(current: GarminTokens, payload: { access_token?: string; refresh_token?: string }): GarminTokens {
  if (!payload.access_token) throw new GarminSyncError("auth", "Garmin token refresh returned no access token.");
  return {
    di_token: payload.access_token,
    di_refresh_token: payload.refresh_token || current.di_refresh_token,
    di_client_id: current.di_client_id,
    display_name: current.display_name,
  };
}

const LOGIN_HINT =
  "Workers cannot sign in to Garmin. On your own machine run scripts/garmin_login.py, then load the token with scripts/garmin-token-sql.ts and wrangler d1 execute. The hourly job will refresh that token.";

export async function readGarminTokens(db: DB): Promise<GarminTokens | null> {
  const row = (await db.prepare("SELECT json FROM garmin_tokens WHERE id = 1").get()) as { json: string } | undefined;
  if (!row) return null;
  const parsed = JSON.parse(row.json) as Partial<GarminTokens>;
  if (!parsed.di_token || !parsed.di_refresh_token || !parsed.di_client_id) return null;
  return {
    di_token: parsed.di_token,
    di_refresh_token: parsed.di_refresh_token,
    di_client_id: parsed.di_client_id,
    display_name: parsed.display_name,
  };
}

export async function writeGarminTokens(db: DB, tokens: GarminTokens) {
  await db.prepare(
    `INSERT INTO garmin_tokens (id, json, updated_at) VALUES (1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at`,
  ).run(JSON.stringify(tokens), new Date().toISOString());
}

function basicAuth(clientId: string): string {
  return `Basic ${Buffer.from(`${clientId}:`).toString("base64")}`;
}

function tokenStale(token: string, now = Date.now()): boolean {
  const parts = token.split(".");
  if (parts.length < 2) return true;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as { exp?: number };
    return typeof payload.exp !== "number" || payload.exp * 1000 < now + 10 * 60 * 1000;
  } catch {
    return true;
  }
}

async function refreshTokens(tokens: GarminTokens): Promise<GarminTokens> {
  let response: Response;
  try {
    response = await fetch(TOKEN_URL, {
      method: "POST",
      headers: {
        ...NATIVE_HEADERS,
        Authorization: basicAuth(tokens.di_client_id),
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: tokens.di_client_id,
        refresh_token: tokens.di_refresh_token,
      }),
    });
  } catch {
    throw new GarminSyncError("network", "Could not reach Garmin to refresh the saved token.");
  }
  if (response.status === 429) {
    throw new GarminSyncError("rate", "Garmin rate-limited the token refresh. The next hour will try again.");
  }
  if (!response.ok) {
    throw new GarminSyncError("auth", `Garmin rejected the saved token (${response.status}). ${LOGIN_HINT}`);
  }
  return tokensFromRefresh(tokens, (await response.json()) as { access_token?: string; refresh_token?: string });
}

async function connectGet(token: string, path: string, params?: Record<string, string>): Promise<unknown> {
  const url = new URL(CONNECT + path);
  for (const [key, value] of Object.entries(params ?? {})) url.searchParams.set(key, value);
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { ...NATIVE_HEADERS, Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
  } catch {
    throw new GarminSyncError("network", "Could not reach Garmin Connect.");
  }
  if (response.status === 404 || response.status === 204) return null;
  if (response.status === 429) throw new GarminSyncError("rate", "Garmin rate-limited the sync. The next hour will try again.");
  if (response.status === 401 || response.status === 403) {
    throw new GarminSyncError("auth", `Garmin refused the access token (${response.status}). ${LOGIN_HINT}`);
  }
  if (!response.ok) throw new GarminSyncError("network", `Garmin returned ${response.status} for ${path}.`);
  return response.json();
}

async function activitiesBetween(token: string, since: string, until: string): Promise<GarminActivity[]> {
  const found: GarminActivity[] = [];
  for (let start = 0; start < 100; start += 20) {
    const page = await connectGet(token, "/activitylist-service/activities/search/activities", {
      startDate: since,
      endDate: until,
      start: String(start),
      limit: "20",
    });
    const rows = Array.isArray(page) ? page : [];
    if (!rows.length) break;
    for (const raw of rows) {
      if (!raw || typeof raw !== "object") continue;
      const activity = activityFromConnect(raw as Record<string, unknown>);
      if (activity && activity.date >= since && activity.date <= until) found.push(activity);
    }
    if (rows.length < 20) break;
  }
  return found;
}

async function wellnessFor(token: string, displayName: string, dates: string[]): Promise<GarminWellness[]> {
  const first = dates[0];
  const last = dates[dates.length - 1];
  let bodies: ReturnType<typeof bodyByDate> = {};
  try {
    bodies = bodyByDate(await connectGet(token, "/weight-service/weight/dateRange", { startDate: first, endDate: last }));
  } catch (error) {
    if (error instanceof GarminSyncError && (error.code === "auth" || error.code === "rate")) throw error;
    bodies = {};
  }
  const days: GarminWellness[] = [];
  for (const date of dates) {
    const entry: GarminWellness = {
      date,
      sleepHours: null,
      sleepScore: null,
      hrv: null,
      readiness: null,
      restingHr: null,
      weightKg: bodies[date]?.weightKg ?? null,
      bodyFatPct: bodies[date]?.bodyFatPct ?? null,
    };
    const sleep = await softGet(token, `/wellness-service/wellness/dailySleepData/${encodeURIComponent(displayName)}`, {
      date,
      nonSleepBufferMinutes: "60",
    });
    const slept = sleepFields(sleep);
    entry.sleepHours = slept.hours;
    entry.sleepScore = slept.score;
    entry.hrv = hrvValue(await softGet(token, `/hrv-service/hrv/${date}`));
    entry.readiness = readinessValue(await softGet(token, `/metrics-service/metrics/trainingreadiness/${date}`));
    const summary = await softGet(token, `/usersummary-service/usersummary/daily/${encodeURIComponent(displayName)}`, {
      calendarDate: date,
    });
    const rhr = await softGet(token, `/userstats-service/wellness/daily/${encodeURIComponent(displayName)}`, {
      fromDate: date,
      untilDate: date,
      metricId: "60",
    });
    entry.restingHr = restingHr(summary, rhr);
    if (Object.values(entry).some((value, index) => index > 0 && value != null)) days.push(entry);
  }
  return days;
}

async function softGet(token: string, path: string, params?: Record<string, string>): Promise<unknown> {
  try {
    return await connectGet(token, path, params);
  } catch (error) {
    if (error instanceof GarminSyncError && (error.code === "auth" || error.code === "rate")) throw error;
    return null;
  }
}

export function connectGarminClient(db: DB): GarminClient {
  return {
    async pull(since, wellnessDates) {
      let tokens = await readGarminTokens(db);
      if (!tokens) throw new GarminSyncError("config", `No Garmin token is stored in D1. ${LOGIN_HINT}`);
      if (tokenStale(tokens.di_token)) {
        tokens = await refreshTokens(tokens);
        await writeGarminTokens(db, tokens);
      }
      if (!tokens.display_name) {
        const profile = (await connectGet(tokens.di_token, "/userprofile-service/socialProfile")) as {
          displayName?: string;
        } | null;
        if (!profile?.displayName) throw new GarminSyncError("auth", `Garmin did not return a profile name. ${LOGIN_HINT}`);
        tokens = { ...tokens, display_name: profile.displayName };
        await writeGarminTokens(db, tokens);
      }
      const displayName = tokens.display_name;
      if (!displayName) throw new GarminSyncError("auth", `Garmin did not return a profile name. ${LOGIN_HINT}`);
      const until = wellnessDates[wellnessDates.length - 1] || since;
      const activities = await activitiesBetween(tokens.di_token, since, until);
      const wellness = wellnessDates.length ? await wellnessFor(tokens.di_token, displayName, wellnessDates) : [];
      const pull: GarminPull = { activities, wellness };
      return pull;
    },
  };
}

export async function pullWorkerSlice(db: DB, today: string, hour: number): Promise<SyncResult> {
  const cursor = (await db.prepare("SELECT value FROM meta WHERE key = 'garmin-cursor'").get()) as { value: string } | undefined;
  const slice = workerSyncSlice(today, cursor?.value ?? null, hour);
  const result = await applyGarminPull(db, await connectGarminClient(db).pull(slice.since, slice.dates));
  await db.prepare(
    `INSERT INTO meta (key, value) VALUES ('garmin-cursor', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(slice.nextCursor);
  return result;
}
