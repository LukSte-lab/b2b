import { spawn } from "child_process";
import path from "path";
import { GarminSyncError, type GarminClient, type GarminPull } from "./types";

function tokenDir(): string {
  if (process.env.GARMIN_TOKEN_DIR) return process.env.GARMIN_TOKEN_DIR;
  if (process.env.DATABASE_PATH?.startsWith("/data")) return "/data/garmin";
  return path.join(process.cwd(), "data", "garmin");
}

export function pythonGarminClient(): GarminClient {
  return {
    pull(since, wellnessDates) {
      return runPython(since, wellnessDates);
    },
  };
}

function runPython(since: string, wellnessDates: string[]): Promise<GarminPull> {
  const until = wellnessDates[wellnessDates.length - 1] || since;
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.env.GARMIN_PYTHON || "python3",
      [
        path.join(process.cwd(), "scripts", "garmin_fetch.py"),
        "--since",
        since,
        "--until",
        until,
        "--wellness",
        wellnessDates.join(","),
      ],
      {
        env: { ...process.env, GARMIN_TOKEN_DIR: tokenDir() },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new GarminSyncError("network", "Garmin sync timed out after 3 minutes."));
    }, 180_000);
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", () => {
      clearTimeout(timer);
      reject(new GarminSyncError("config", "python3 is not available in this container."));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      let parsed: { error?: string; message?: string; activities?: GarminPull["activities"]; wellness?: GarminPull["wellness"] } | null =
        null;
      try {
        parsed = JSON.parse(stdout);
      } catch {
        parsed = null;
      }
      if (code === 0 && parsed?.activities && parsed.wellness) {
        resolve({ activities: parsed.activities, wellness: parsed.wellness });
        return;
      }
      const message = parsed?.message || "Garmin sync failed.";
      const kind = parsed?.error;
      if (kind === "mfa" || kind === "auth" || kind === "rate" || kind === "config" || kind === "network") {
        reject(new GarminSyncError(kind, message));
        return;
      }
      reject(new GarminSyncError("network", stderr.trim().slice(0, 240) || message));
    });
  });
}
