export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !(init.body instanceof FormData) && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  const res = await fetch(path, { ...init, headers, cache: "no-store" });
  if (res.status === 401) {
    if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
      window.location.href = "/login";
    }
    throw new Error("Sign in again");
  }
  const text = await res.text();
  const isJson = (res.headers.get("content-type") || "").includes("json");
  const parsed = isJson && text ? JSON.parse(text) : text;
  if (!res.ok) {
    const message = typeof parsed === "object" && parsed && "error" in parsed ? String(parsed.error) : text;
    throw new Error(message || `Request failed (${res.status})`);
  }
  return parsed as T;
}

export function saveCache(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode */
  }
}

export function readCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
