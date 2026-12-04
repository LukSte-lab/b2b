import { parseCsv } from "./csv";
import { parseDuration, parsePace, numOrNull } from "./format";
import { fatGrams } from "./macros";
import { PLAN_START } from "./athlete";
import type { ActivityKind, Confidence, DayType, MealType, PlanStatus, SessionType } from "./types";

export type SheetSection = { sheet: string; csv: string };

export type ImportedActivity = {
  date: string;
  kind: ActivityKind;
  name: string;
  durationMin: number | null;
  distanceKm: number | null;
  paceSecPerKm: number | null;
  avgHr: number | null;
  maxHr: number | null;
  trainingEffectAerobic: number | null;
  trainingEffectAnaerobic: number | null;
  trainingLoad: number | null;
  notes: string | null;
  externalKey: string;
  source: "import";
};

export type ImportedDaily = {
  date: string;
  readiness?: number | null;
  hrv?: number | null;
  sleepHours?: number | null;
  sleepScore?: number | null;
  restingHr?: number | null;
  acuteLoad?: number | null;
  weightKg?: number | null;
  bodyFatPct?: number | null;
  adherence?: string | null;
  coachNote?: string | null;
};

export type ImportedPlan = {
  date: string;
  sessionType?: SessionType;
  title?: string;
  detail?: string;
  km?: number | null;
  targetHr?: string | null;
  durationMin?: number | null;
  startTime?: string;
  kcal?: number;
  carbsG?: number;
  proteinG?: number;
  fatG?: number;
  fuelling?: string;
  dayType?: DayType;
  status?: PlanStatus;
  carbsMin?: number;
  carbsMax?: number;
  week?: number;
};

export type ImportedFood = {
  date: string;
  time: string;
  mealType: MealType;
  foods: string;
  portions: string | null;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  confidence: Confidence;
  note: string | null;
  externalKey?: string | null;
};

export type ImportedBody = {
  date: string;
  weightKg: number | null;
  bodyFatPct: number | null;
  waistCm: number | null;
  chestCm: number | null;
  hipsCm: number | null;
  armsCm: number | null;
  thighCm: number | null;
  restingHr: number | null;
  note: string | null;
  externalKey?: string | null;
};

export type ImportBundle = {
  plan: ImportedPlan[];
  activities: ImportedActivity[];
  daily: ImportedDaily[];
  food: ImportedFood[];
  body: ImportedBody[];
  benchmarks: { key: string; label: string; value: string }[];
};

const HEADER_ALIAS: Record<string, string> = {
  date: "date",
  day: "weekday",
  weekday: "weekday",
  week: "week",
  session: "session",
  "session type": "session",
  activity: "activity",
  "activity name": "activity",
  title: "title",
  detail: "detail",
  details: "detail",
  description: "detail",
  notes: "notes",
  note: "notes",
  "coach note": "coachNote",
  "coach notes": "coachNote",
  km: "km",
  kms: "km",
  distance: "km",
  "distance km": "km",
  "planned distance km": "km",
  "planned session detail": "detail",
  "planned session": "planned",
  "actual activity": "activity",
  "activity type": "kind",
  "target hr": "targetHr",
  "target hr / effort": "targetHr",
  "kcal target": "kcal",
  "avg pace": "pace",
  "training readiness": "readiness",
  "hrv overnight ms": "hrv",
  hr: "hr",
  "avg hr": "hr",
  "average hr": "hr",
  "heart rate": "hr",
  "max hr": "maxHr",
  duration: "duration",
  "duration min": "duration",
  time: "time",
  "start time": "startTime",
  start: "startTime",
  kcal: "kcal",
  calories: "kcal",
  carbs: "carbs",
  "carbs g": "carbs",
  carbohydrates: "carbs",
  protein: "protein",
  "protein g": "protein",
  fat: "fat",
  "fat g": "fat",
  fuelling: "fuelling",
  fueling: "fuelling",
  fuel: "fuelling",
  status: "status",
  "done vs plan": "status",
  done: "status",
  "day type": "dayType",
  pace: "pace",
  "training effect": "te",
  "training effect aerobic": "te",
  aerobic: "te",
  "aerobic te": "te",
  anaerobic: "anaerobic",
  "anaerobic te": "anaerobic",
  load: "load",
  "training load": "load",
  "exercise load": "load",
  readiness: "readiness",
  hrv: "hrv",
  "hrv ms": "hrv",
  sleep: "sleep",
  "sleep hours": "sleep",
  "sleep h": "sleep",
  "sleep score": "sleepScore",
  "resting hr": "rhr",
  rhr: "rhr",
  "resting heart rate": "rhr",
  "acute load": "acuteLoad",
  weight: "weight",
  "weight kg": "weight",
  "body fat": "bodyFat",
  "body fat %": "bodyFat",
  "bodyfat": "bodyFat",
  bf: "bodyFat",
  waist: "waist",
  "waist cm": "waist",
  chest: "chest",
  "chest cm": "chest",
  hips: "hips",
  "hips cm": "hips",
  arms: "arms",
  arm: "arms",
  "arms cm": "arms",
  thigh: "thigh",
  "thigh cm": "thigh",
  meal: "meal",
  "meal type": "meal",
  foods: "foods",
  food: "foods",
  "foods & portions": "foods",
  "foods and portions": "foods",
  portions: "portions",
  portion: "portions",
  confidence: "confidence",
  kind: "kind",
  key: "key",
  label: "label",
  value: "value",
  benchmark: "label",
};

function normHeader(header: string): string {
  const key = header.trim().toLowerCase().replace(/\s+/g, " ");
  return HEADER_ALIAS[key] ?? key;
}

function records(csv: string): Record<string, string>[] {
  const rows = parseCsv(csv);
  if (!rows.length) return [];
  const headers = rows[0].map(normHeader);
  return rows.slice(1).map((row) => {
    const record: Record<string, string> = {};
    headers.forEach((header, index) => {
      if (!header) return;
      record[header] = (row[index] ?? "").trim();
    });
    return record;
  }).filter((record) => Object.values(record).some((value) => value !== ""));
}

function isoDate(value: string): string | null {
  const trimmed = value.trim();
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = trimmed.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  // "Wed, 2 Dec 2026" is parsed by Date.parse in the *local* zone; read it back in the same zone.
  const named = trimmed.match(/^(?:[A-Za-z]{3,9},?\s+)?(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})$/);
  if (named) {
    const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    const month = months.indexOf(named[2].slice(0, 3).toLowerCase());
    if (month >= 0) return `${named[3]}-${String(month + 1).padStart(2, "0")}-${named[1].padStart(2, "0")}`;
  }
  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed) && /[a-z]/i.test(trimmed)) {
    const dt = new Date(parsed);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const d = String(dt.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return null;
}

function kindFrom(text: string): ActivityKind {
  const value = text.toLowerCase();
  if (value.includes("gym") || value.includes("strength") || value.includes("weights")) return "gym";
  if (value.includes("ride") || value.includes("cycl") || value.includes("bike")) return "ride";
  if (value.includes("hike") || value.includes("walk")) return "hike";
  if (value.includes("run") || value.includes("jog")) return "run";
  return "other";
}

function statusFrom(text: string): PlanStatus | null {
  const value = text.trim().toLowerCase();
  if (!value) return null;
  if (["done", "yes", "y", "complete", "completed", "x"].includes(value)) return "done";
  if (value.includes("swap")) return "swapped";
  if (value.includes("skip") || value === "no" || value === "missed") return "skipped";
  if (value.includes("partial")) return "skipped";
  if (value.includes("plan")) return "planned";
  return null;
}

function sessionFrom(text: string, detail = ""): SessionType | undefined {
  const type = text.trim().toLowerCase();
  if (!type) return undefined;
  const value = `${type} ${detail}`.toLowerCase();
  if (type.includes("race")) return "race";
  if (type.includes("long")) return "long_run";
  if (type.includes("ride") || type.includes("spin")) return "ride";
  if (type.includes("hike")) return "hike";
  if (type.includes("rest")) return "rest";
  if (type.includes("gym") || type.includes("strength")) {
    if (type.includes("run")) return "gym_light";
    if (value.includes("chest") || value.includes("triceps")) return "gym_chest";
    if (value.includes("back") || value.includes("biceps") || value.includes("shoulder")) return "gym_back";
    if (value.includes("light") || value.includes("upper")) return "gym_light";
    return "gym_light";
  }
  if (type.includes("run")) {
    if (value.includes("threshold") || value.includes("steady")) return "threshold";
    if (value.includes("goal pace") || value.includes("6:52") || value.includes("6:50")) return "goal_pace";
    return "easy_run";
  }
  return undefined;
}

function carbsFrom(value: string): { carbsG: number; carbsMin: number; carbsMax: number } | null {
  const cleaned = value.replace(/,/g, "").replace(/[–—]/g, "-");
  const range = cleaned.match(/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/);
  if (range) {
    const carbsMin = Number(range[1]);
    const carbsMax = Number(range[2]);
    return { carbsG: Math.round((carbsMin + carbsMax) / 2), carbsMin, carbsMax };
  }
  const single = numOrNull(cleaned);
  if (single == null) return null;
  return { carbsG: single, carbsMin: single, carbsMax: single };
}

function hoursFrom(value: string): number | null {
  const clock = value.trim().match(/^(\d+):(\d{2})$/);
  if (clock) return Math.round((Number(clock[1]) + Number(clock[2]) / 60) * 100) / 100;
  return numOrNull(value);
}

function titleFrom(detail: string, session: SessionType | undefined, km: number | null): string {
  if (session === "race") return km ? `Burj2Burj · ${km} km` : "Burj2Burj";
  const cleaned = detail.replace(/\s+/g, " ").trim();
  let head = cleaned.split(/[·;(]/)[0].trim();
  const colonAt = head.indexOf(":");
  if (colonAt >= 12) head = head.slice(0, colonAt).trim();
  if (head.length > 84) head = `${head.slice(0, 81).replace(/\s+\S*$/, "")}…`;
  if (head.length >= 3) return head;
  return km ? `${km} km` : "Session";
}

function fuellingFrom(detail: string, dayType: DayType): string {
  const parts = detail.split(/;\s+|(?<=\.)\s+/).map((part) => part.trim()).filter(Boolean);
  const hits = parts.filter((part) => /date|honey|drink|water|breakfast|carb load|banana|oats|toast/i.test(part));
  if (hits.length) return hits.join(" ");
  if (dayType === "load") return "Carb load. Familiar food only: rice, bread, potatoes, fruit, yoghurt, honey, dates. No gels.";
  if (dayType === "rest") return "No session fuel. Rest-day plate.";
  if (dayType === "long") return "Dates or honey with a pinch of salt. No gels.";
  if (dayType === "ride") return "Water. A date or honey with salt only if the ride passes 75 minutes. No gel.";
  return "No gel. Water on easy runs. Eat after the gym.";
}

function startTimeFor(detail: string, session: SessionType | undefined): string {
  if (!session || session === "rest") return "";
  if (session === "race" || /06:30/.test(detail)) return "06:30";
  return "06:00";
}

function durationHint(detail: string, session: SessionType | undefined): number | null {
  if (session !== "ride" && session !== "gym_light" && session !== "gym_chest" && session !== "gym_back") return null;
  const range = detail.match(/(\d+)\s*[–-]\s*(\d+)\s*min/);
  if (range) return Number(range[2]);
  const one = detail.match(/(\d+)\s*min/);
  if (one && Number(one[1]) <= 180) return Number(one[1]);
  return null;
}

function dayTypeFrom(session: SessionType | undefined, kcal: number | null, protein: number | null): DayType {
  if (kcal != null && kcal >= 3000 && protein != null && protein <= 140) return "load";
  if (session === "rest") return "rest";
  if (session === "ride") return "ride";
  if (session === "long_run" || session === "race") return "long";
  return "train";
}

function sheetName(section: SheetSection): string {
  return section.sheet.trim().toLowerCase();
}

export function extractSections(input: unknown): SheetSection[] | null {
  if (!input || typeof input !== "object") return null;
  const record = input as Record<string, unknown>;
  if (Array.isArray(record.ranges)) {
    const sections: SheetSection[] = [];
    for (const range of record.ranges) {
      if (!range || typeof range !== "object") continue;
      const item = range as Record<string, unknown>;
      const csv = item.csv ?? item.text ?? item.values ?? item.content;
      if (typeof csv !== "string") continue;
      const sheet = String(item.sheet ?? item.name ?? item.title ?? item.range ?? "Sheet");
      sections.push({ sheet, csv });
    }
    return sections.length ? sections : null;
  }
  const sections: SheetSection[] = [];
  for (const [key, value] of Object.entries(record)) {
    if (typeof value === "string" && value.includes(",")) {
      sections.push({ sheet: key, csv: value });
    }
  }
  return sections.length ? sections : null;
}

export function isSheetExport(input: unknown): boolean {
  const sections = extractSections(input);
  if (!sections) return false;
  return sections.some((section) => /plan|tracker|benchmark|food|daily/i.test(section.sheet));
}

function mealType(value: string): MealType {
  const text = value.toLowerCase();
  if (text.includes("break")) return "breakfast";
  if (text.includes("lunch")) return "lunch";
  if (text.includes("dinner") || text.includes("supper")) return "dinner";
  if (text.includes("pre")) return "pre-session";
  if (text.includes("during")) return "during";
  if (text.includes("post")) return "post-session";
  if (text.includes("snack")) return "snack";
  return "snack";
}

export function foodClock(value: string): string {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return "08:00";
  return `${match[1].padStart(2, "0")}:${match[2]}`;
}

export function foodExternalKey(date: string, time: string, meal: string): string {
  return `food:${date}:${foodClock(time)}:${meal}`;
}

function confidence(value: string): Confidence {
  const text = value.toLowerCase();
  if (text.startsWith("h")) return "high";
  if (text.startsWith("l")) return "low";
  return "medium";
}

export function bundleFromSections(sections: SheetSection[]): ImportBundle {
  const bundle: ImportBundle = {
    plan: [],
    activities: [],
    daily: [],
    food: [],
    body: [],
    benchmarks: [],
  };
  for (const section of sections) {
    const name = sheetName(section);
    const table = records(section.csv);
    if (name.includes("benchmark")) {
      for (const row of table) {
        const label = row.label || row.key || row.benchmark || "";
        const value = row.value || "";
        if (!label || !value) continue;
        bundle.benchmarks.push({
          key: (row.key || label).toLowerCase().replace(/\s+/g, "_").slice(0, 80),
          label,
          value,
        });
      }
      continue;
    }
    if (name.includes("food") || name.includes("nutrition") || name.includes("meal")) {
      for (const row of table) {
        const date = isoDate(row.date || "");
        const foods = row.foods || row.food || "";
        if (!date || !foods) continue;
        const time = foodClock(row.time || "08:00");
        const meal = mealType(row.meal || "");
        bundle.food.push({
          date,
          time,
          mealType: meal,
          foods,
          portions: row.portions || null,
          kcal: numOrNull(row.kcal) ?? 0,
          proteinG: numOrNull(row.protein) ?? 0,
          carbsG: numOrNull(row.carbs) ?? 0,
          fatG: numOrNull(row.fat) ?? 0,
          confidence: confidence(row.confidence || ""),
          note: row.notes || null,
          externalKey: foodExternalKey(date, time, meal),
        });
      }
      continue;
    }
    if (name.includes("tracker") || name.includes("daily") || name.includes("garmin") || name.includes("log")) {
      for (const row of table) {
        const date = isoDate(row.date || "");
        if (!date) continue;
        const daily: ImportedDaily = { date };
        if (row.readiness) daily.readiness = numOrNull(row.readiness);
        if (row.hrv) daily.hrv = numOrNull(row.hrv);
        if (row.sleep) daily.sleepHours = hoursFrom(row.sleep);
        if (row.sleepScore) daily.sleepScore = numOrNull(row.sleepScore);
        if (row.rhr) daily.restingHr = numOrNull(row.rhr);
        if (row.acuteLoad) daily.acuteLoad = numOrNull(row.acuteLoad);
        if (row.weight) daily.weightKg = numOrNull(row.weight);
        if (row.bodyFat) daily.bodyFatPct = numOrNull(row.bodyFat);
        if (row.coachNote) daily.coachNote = row.coachNote;
        if (row.status) daily.adherence = statusFrom(row.status);
        const hasDaily = ["readiness", "hrv", "sleepHours", "sleepScore", "restingHr", "acuteLoad", "weightKg", "bodyFatPct", "coachNote", "adherence"].some(
          (key) => daily[key as keyof ImportedDaily] != null,
        );
        if (hasDaily) bundle.daily.push(daily);
        if (row.weight || row.bodyFat || row.rhr) {
          bundle.body.push({
            date,
            weightKg: numOrNull(row.weight),
            bodyFatPct: numOrNull(row.bodyFat),
            waistCm: numOrNull(row.waist),
            chestCm: numOrNull(row.chest),
            hipsCm: numOrNull(row.hips),
            armsCm: numOrNull(row.arms),
            thighCm: numOrNull(row.thigh),
            restingHr: numOrNull(row.rhr),
            note: "From daily tracker import",
            externalKey: `sheet:body:${date}`,
          });
        }
        const activityName = row.activity || "";
        const restWithoutWork = /^rest\b/i.test(activityName) && !row.duration && !row.km;
        const hasSport = Boolean(row.duration || row.km || row.hr || row.load || row.te);
        if (activityName && hasSport && !restWithoutWork) {
          const kind = row.kind || row.type ? kindFrom(row.kind || row.type) : kindFrom(activityName);
          const pace = row.pace && !/km\/h/i.test(row.pace) ? parsePace(row.pace) : null;
          bundle.activities.push({
            date,
            kind: kind === "other" && row.km ? "run" : kind,
            name: activityName,
            durationMin: row.duration ? parseDuration(row.duration) : null,
            distanceKm: numOrNull(row.km),
            paceSecPerKm: pace,
            avgHr: numOrNull(row.hr),
            maxHr: numOrNull(row.maxHr),
            trainingEffectAerobic: numOrNull(row.te),
            trainingEffectAnaerobic: numOrNull(row.anaerobic),
            trainingLoad: numOrNull(row.load),
            notes: row.coachNote || null,
            externalKey: `sheet:activity:${date}`,
            source: "import",
          });
        }
        const planStatus = row.status ? statusFrom(row.status) : null;
        const alreadyPlanned = bundle.plan.some((day) => day.date === date && day.detail);
        if (alreadyPlanned) {
          if (planStatus) bundle.plan.push({ date, status: planStatus });
        } else if (date < PLAN_START && (activityName || planStatus)) {
          const session = sessionFrom(row.kind || row.activity || "", row.coachNote || "");
          const km = numOrNull(row.km);
          bundle.plan.push({
            date,
            week: 0,
            sessionType: session,
            title: activityName || row.planned || "History",
            detail: row.coachNote || row.planned || activityName,
            km,
            durationMin: row.duration ? parseDuration(row.duration) : null,
            status: planStatus ?? "done",
            dayType: dayTypeFrom(session, null, null),
            fuelling: "Before the block. Logged from the daily tracker.",
            startTime: session && session !== "rest" ? "06:00" : "",
          });
        } else if (planStatus) {
          bundle.plan.push({ date, status: planStatus });
        }
      }
      continue;
    }
    if (name.includes("plan")) {
      for (const row of table) {
        const date = isoDate(row.date || "");
        if (!date) continue;
        const detail = row.detail || "";
        const session = sessionFrom(row.session || row.type || "", detail);
        const kcal = row.kcal ? numOrNull(row.kcal) : null;
        const protein = row.protein ? numOrNull(row.protein) : null;
        const carbs = row.carbs ? carbsFrom(row.carbs) : null;
        const dayType = dayTypeFrom(session, kcal, protein);
        const km = row.km ? numOrNull(row.km) : null;
        const status = row.status ? statusFrom(row.status) : null;
        bundle.plan.push({
          date,
          week: date < PLAN_START ? 0 : undefined,
          ...(session ? { sessionType: session } : {}),
          title: titleFrom(detail, session, km),
          ...(detail ? { detail } : {}),
          km,
          targetHr: row.targetHr || null,
          durationMin: row.duration ? parseDuration(row.duration) : durationHint(detail, session),
          startTime: row.startTime || startTimeFor(detail, session),
          ...(kcal != null ? { kcal } : {}),
          ...(carbs ? carbs : {}),
          ...(protein != null ? { proteinG: protein } : {}),
          ...(kcal != null && carbs && protein != null ? { fatG: fatGrams(kcal, carbs.carbsG, protein) } : {}),
          dayType,
          fuelling: row.fuelling || fuellingFrom(detail, dayType),
          ...(status ? { status } : {}),
        });
      }
    }
  }
  return bundle;
}

export function bundleFromSheetExport(input: unknown): ImportBundle | null {
  const sections = extractSections(input);
  if (!sections) return null;
  return bundleFromSections(sections);
}

export function csvDataset(dataset: string, csv: string): ImportBundle {
  return bundleFromSections([{ sheet: dataset, csv }]);
}
