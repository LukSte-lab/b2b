import { parseCsv } from "./csv";
import { parseDuration, parsePace, numOrNull } from "./format";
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
  "target hr": "targetHr",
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

function sessionFrom(text: string): SessionType | undefined {
  const value = text.trim().toLowerCase();
  if (!value) return undefined;
  if (value.includes("rest") || value.includes("carb")) return value.includes("carb") ? "rest" : "rest";
  if (value.includes("race")) return "race";
  if (value.includes("shake")) return "shakeout";
  if (value.includes("rehears")) return "rehearsal";
  if (value.includes("threshold") || value.includes("tempo")) return "threshold";
  if (value.includes("goal")) return "goal_pace";
  if (value.includes("long")) return "long_run";
  if (value.includes("chest") || value.includes("triceps")) return "gym_chest";
  if (value.includes("back") || value.includes("biceps")) return "gym_back";
  if (value.includes("gym") || value.includes("strength")) return "gym_light";
  if (value.includes("ride") || value.includes("bike") || value.includes("cycl")) return "ride";
  if (value.includes("hike")) return "hike";
  if (value.includes("easy") || value.includes("run")) return "easy_run";
  return undefined;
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
        if (!date || !(row.foods || row.food)) continue;
        bundle.food.push({
          date,
          time: row.time || "08:00",
          mealType: mealType(row.meal || ""),
          foods: row.foods,
          portions: row.portions || null,
          kcal: numOrNull(row.kcal) ?? 0,
          proteinG: numOrNull(row.protein) ?? 0,
          carbsG: numOrNull(row.carbs) ?? 0,
          fatG: numOrNull(row.fat) ?? 0,
          confidence: confidence(row.confidence || ""),
          note: row.notes || null,
          externalKey: `sheet:food:${date}:${row.time || "08:00"}:${row.foods}`.slice(0, 180),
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
        if (row.sleep) daily.sleepHours = numOrNull(row.sleep);
        if (row.sleepScore) daily.sleepScore = numOrNull(row.sleepScore);
        if (row.rhr) daily.restingHr = numOrNull(row.rhr);
        if (row.acuteLoad) daily.acuteLoad = numOrNull(row.acuteLoad);
        if (row.weight) daily.weightKg = numOrNull(row.weight);
        if (row.bodyFat) daily.bodyFatPct = numOrNull(row.bodyFat);
        if (row.coachNote) daily.coachNote = row.coachNote;
        if (row.status) daily.adherence = statusFrom(row.status);
        bundle.daily.push(daily);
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
        const hasSport =
          activityName ||
          row.km ||
          row.duration ||
          row.pace ||
          row.hr ||
          row.load;
        if (hasSport && !/^rest$/i.test(activityName)) {
          const kind = row.kind || row.type ? kindFrom(row.kind || row.type) : kindFrom(activityName);
          bundle.activities.push({
            date,
            kind: kind === "other" && row.km ? "run" : kind,
            name: activityName || kind,
            durationMin: row.duration ? parseDuration(row.duration) : null,
            distanceKm: numOrNull(row.km),
            paceSecPerKm: row.pace ? parsePace(row.pace) : null,
            avgHr: numOrNull(row.hr),
            maxHr: numOrNull(row.maxHr),
            trainingEffectAerobic: numOrNull(row.te),
            trainingEffectAnaerobic: numOrNull(row.anaerobic),
            trainingLoad: numOrNull(row.load),
            notes: row.notes && row.notes !== row.coachNote ? row.notes : null,
            externalKey: `sheet:activity:${date}`,
            source: "import",
          });
        }
        const session = sessionFrom(row.session || "");
        // A tracker "type" column is the sport (run/gym/ride/hike), not a plan edit.
        const planStatus = row.status ? statusFrom(row.status) : null;
        if (session || planStatus) {
          bundle.plan.push({
            date,
            ...(session ? { sessionType: session } : {}),
            ...(planStatus ? { status: planStatus } : {}),
          });
        }
      }
      continue;
    }
    if (name.includes("plan")) {
      for (const row of table) {
        const date = isoDate(row.date || "");
        if (!date) continue;
        const session = sessionFrom(row.session || row.type || row.title || "");
        const status = row.status ? statusFrom(row.status) : null;
        bundle.plan.push({
          date,
          ...(session ? { sessionType: session } : {}),
          ...(row.title ? { title: row.title } : {}),
          ...(row.detail ? { detail: row.detail } : {}),
          ...(row.km ? { km: numOrNull(row.km) } : {}),
          ...(row.targetHr ? { targetHr: row.targetHr } : {}),
          ...(row.duration ? { durationMin: parseDuration(row.duration) } : {}),
          ...(row.startTime ? { startTime: row.startTime } : {}),
          ...(row.kcal ? { kcal: numOrNull(row.kcal) ?? undefined } : {}),
          ...(row.carbs ? { carbsG: numOrNull(row.carbs) ?? undefined } : {}),
          ...(row.protein ? { proteinG: numOrNull(row.protein) ?? undefined } : {}),
          ...(row.fat ? { fatG: numOrNull(row.fat) ?? undefined } : {}),
          ...(row.fuelling ? { fuelling: row.fuelling } : {}),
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
