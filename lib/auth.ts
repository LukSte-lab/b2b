import { createHash, createHmac, timingSafeEqual } from "crypto";

export const SESSION_COOKIE = "b2b_session";
const NINETY_DAYS_MS = 1000 * 60 * 60 * 24 * 90;

function requiredSecret(name: string, devFallback?: string): string {
  const value = process.env[name];
  if (value) return value;
  if (process.env.NODE_ENV === "production" || !devFallback) {
    throw new Error(`${name} is not set. Add it to the host environment before starting.`);
  }
  return devFallback;
}

export function sessionSecret(): string {
  return requiredSecret("SESSION_SECRET", "dev-only-session-secret");
}

export function appPasscode(): string {
  return requiredSecret("APP_PASSCODE");
}

export function importApiKey(): string {
  return requiredSecret("IMPORT_API_KEY");
}

export function usingDefaultSecrets(): boolean {
  return !process.env.APP_PASSCODE || !process.env.SESSION_SECRET || !process.env.IMPORT_API_KEY;
}

export function safeEqual(a: string, b: string): boolean {
  const left = createHash("sha256").update(a).digest();
  const right = createHash("sha256").update(b).digest();
  return timingSafeEqual(left, right);
}

export function checkPasscode(input: string): boolean {
  return safeEqual(input, appPasscode());
}

export function signSession(now = Date.now()): { token: string; expiresAt: string } {
  const exp = now + NINETY_DAYS_MS;
  const payload = Buffer.from(JSON.stringify({ sub: "slobodan", exp })).toString("base64url");
  const sig = createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
  return { token: `${payload}.${sig}`, expiresAt: new Date(exp).toISOString() };
}

export function verifySession(token: string, now = Date.now()): boolean {
  const splitAt = token.lastIndexOf(".");
  if (splitAt <= 0) return false;
  const payload = token.slice(0, splitAt);
  const sig = token.slice(splitAt + 1);
  const expected = createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
  if (!safeEqual(sig, expected)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      sub?: string;
      exp?: number;
    };
    return data.sub === "slobodan" && typeof data.exp === "number" && data.exp > now;
  } catch {
    return false;
  }
}

export function readCookie(req: Request, name: string): string | null {
  const raw = req.headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export function authorize(req: Request): { ok: true; via: "session" | "key" } | { ok: false } {
  const header = req.headers.get("authorization") || "";
  const bearer = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  const apiHeader = req.headers.get("x-api-key")?.trim() || "";
  const key = importApiKey();
  if (apiHeader && safeEqual(apiHeader, key)) return { ok: true, via: "key" };
  if (bearer && safeEqual(bearer, key)) return { ok: true, via: "key" };
  const cookie = readCookie(req, SESSION_COOKIE);
  if (cookie && verifySession(cookie)) return { ok: true, via: "session" };
  if (bearer && verifySession(bearer)) return { ok: true, via: "session" };
  return { ok: false };
}

const attempts = new Map<string, { count: number; reset: number }>();

export function allowLoginAttempt(ip: string, now = Date.now()): boolean {
  const row = attempts.get(ip);
  if (!row || row.reset < now) {
    attempts.set(ip, { count: 1, reset: now + 10 * 60 * 1000 });
    return true;
  }
  row.count += 1;
  return row.count <= 8;
}

export function sessionCookie(token: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  const maxAge = Math.floor(NINETY_DAYS_MS / 1000);
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`;
}

export function clearSessionCookie(): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`;
}
