export function formatPace(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec) || sec <= 0) return "";
  const rounded = Math.round(sec);
  const m = Math.floor(rounded / 60);
  const s = rounded % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function parsePace(value: string): number | null {
  const s = value.trim().toLowerCase().replace("/km", "").replace("min/km", "").trim();
  if (!s) return null;
  const clock = s.match(/^(\d+):(\d{1,2})$/);
  if (clock) {
    const sec = Number(clock[1]) * 60 + Number(clock[2]);
    return sec > 0 ? sec : null;
  }
  const n = Number(s);
  if (Number.isFinite(n) && n > 2 && n < 20) return Math.round(n * 60);
  return null;
}

export function parseDuration(value: string): number | null {
  const s = value.trim().toLowerCase();
  if (!s) return null;
  const hms = s.match(/^(\d+):(\d{2}):(\d{2})$/);
  if (hms) return Number(hms[1]) * 60 + Number(hms[2]) + Number(hms[3]) / 60;
  const ms = s.match(/^(\d+):(\d{2})$/);
  if (ms) return Number(ms[1]) + Number(ms[2]) / 60;
  const n = Number(s.replace(/min(ute)?s?/, "").trim());
  return Number.isFinite(n) ? n : null;
}

export function formatDuration(min: number | null | undefined): string {
  if (min == null || !Number.isFinite(min)) return "—";
  const total = Math.round(min);
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function formatKm(km: number | null | undefined): string {
  if (km == null || !Number.isFinite(km)) return "—";
  return Number.isInteger(km) ? `${km} km` : `${km.toFixed(1)} km`;
}

export function numOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const n = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}
