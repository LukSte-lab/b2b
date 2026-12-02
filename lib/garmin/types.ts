import type { ActivityKind } from "../types";

/** Stable shape produced by scripts/garmin_fetch.py. Tests fake this, not Garmin's raw JSON. */
export type GarminActivity = {
  id: string;
  name: string;
  typeKey: string;
  date: string;
  durationSec: number | null;
  distanceM: number | null;
  avgHr: number | null;
  maxHr: number | null;
  speedMps: number | null;
  calories: number | null;
  aerobicTe: number | null;
  anaerobicTe: number | null;
  trainingLoad: number | null;
};

export type GarminWellness = {
  date: string;
  sleepHours: number | null;
  sleepScore: number | null;
  hrv: number | null;
  readiness: number | null;
  restingHr: number | null;
  weightKg: number | null;
  bodyFatPct: number | null;
};

export type GarminPull = {
  activities: GarminActivity[];
  wellness: GarminWellness[];
};

export type GarminClient = {
  pull(since: string, wellnessDates: string[]): Promise<GarminPull>;
};

export class GarminSyncError extends Error {
  code: "mfa" | "auth" | "rate" | "config" | "network";
  constructor(code: GarminSyncError["code"], message: string) {
    super(message);
    this.code = code;
  }
}

export type SyncStatus = {
  configured: boolean;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  summary: string | null;
  running: boolean;
  caughtUp: boolean;
  syncedThrough: string | null;
  today: string;
};

export type SyncResult = {
  activities: number;
  matchedSheet: number;
  wellness: number;
  markedDone: number;
  markedPartial: number;
};

const TYPE_KIND: Record<string, ActivityKind> = {
  running: "run",
  trail_running: "run",
  treadmill_running: "run",
  track_running: "run",
  street_running: "run",
  cycling: "ride",
  road_biking: "ride",
  indoor_cycling: "ride",
  virtual_ride: "ride",
  mountain_biking: "ride",
  hiking: "hike",
  walking: "hike",
  strength_training: "gym",
  indoor_cardio: "other",
};

export function kindFromTypeKey(typeKey: string): ActivityKind {
  const key = typeKey.toLowerCase();
  if (TYPE_KIND[key]) return TYPE_KIND[key];
  if (key.includes("run")) return "run";
  if (key.includes("cycl") || key.includes("bik")) return "ride";
  if (key.includes("hik") || key.includes("walk")) return "hike";
  if (key.includes("strength") || key.includes("gym") || key.includes("fitness")) return "gym";
  return "other";
}

export function paceFromSpeed(speedMps: number | null, kind: ActivityKind): number | null {
  if (speedMps == null || speedMps <= 0) return null;
  if (kind !== "run" && kind !== "hike") return null;
  return Math.round(1000 / speedMps);
}
