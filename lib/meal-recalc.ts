import type { FoodLog } from "./types";

export type MacroTotals = {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
};

export type MealItem = MacroTotals & {
  id: string;
  name: string;
  portion: string;
  /** Nutrition and quantity from the last estimate (or last successful scale baseline). */
  baseQty: number | null;
  baseUnit: string;
  base: MacroTotals;
};

export type ParsedPortion = {
  qty: number;
  unit: string;
  numberStart: number;
  numberEnd: number;
};

export type RecalcBasis = {
  description: string;
  items: { name: string; unit: string; qty: number | null }[];
};

const UNICODE_FRACTIONS: Record<string, number> = {
  "½": 0.5,
  "¼": 0.25,
  "¾": 0.75,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "⅛": 0.125,
  "⅐": 1 / 7,
  "⅑": 1 / 9,
  "⅒": 0.1,
  "⅕": 0.2,
  "⅖": 0.4,
  "⅗": 0.6,
  "⅘": 0.8,
  "⅙": 1 / 6,
  "⅚": 5 / 6,
};

const UNIT_ALIASES: Record<string, string> = {
  g: "g",
  gram: "g",
  grams: "g",
  kg: "kg",
  kilo: "kg",
  kilos: "kg",
  kilogram: "kg",
  kilograms: "kg",
  ml: "ml",
  milliliter: "ml",
  milliliters: "ml",
  millilitre: "ml",
  millilitres: "ml",
  l: "l",
  liter: "l",
  liters: "l",
  litre: "l",
  litres: "l",
  tbsp: "tbsp",
  tablespoon: "tbsp",
  tablespoons: "tbsp",
  tsp: "tsp",
  teaspoon: "tsp",
  teaspoons: "tsp",
  cup: "cup",
  cups: "cup",
  piece: "piece",
  pieces: "piece",
  pc: "piece",
  pcs: "piece",
  slice: "slice",
  slices: "slice",
  bowl: "bowl",
  bowls: "bowl",
  can: "can",
  cans: "can",
  glass: "glass",
  glasses: "glass",
  handful: "handful",
  handfuls: "handful",
  serving: "serving",
  servings: "serving",
  pack: "pack",
  packs: "pack",
  scoop: "scoop",
  scoops: "scoop",
  clove: "clove",
  cloves: "clove",
  date: "date",
  dates: "date",
  egg: "egg",
  eggs: "egg",
  oz: "oz",
  ounce: "oz",
  ounces: "oz",
  lb: "lb",
  pound: "lb",
  pounds: "lb",
};

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function round0(n: number): number {
  return Math.round(n);
}

export function scaleMacros(macros: MacroTotals, factor: number): MacroTotals {
  return {
    kcal: round1(macros.kcal * factor),
    proteinG: round1(macros.proteinG * factor),
    carbsG: round1(macros.carbsG * factor),
    fatG: round1(macros.fatG * factor),
  };
}

export function sumItemTotals(items: Pick<MealItem, "kcal" | "proteinG" | "carbsG" | "fatG">[]): MacroTotals {
  const sum = items.reduce(
    (acc, item) => ({
      kcal: acc.kcal + item.kcal,
      proteinG: acc.proteinG + item.proteinG,
      carbsG: acc.carbsG + item.carbsG,
      fatG: acc.fatG + item.fatG,
    }),
    { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );
  return {
    kcal: round0(sum.kcal),
    proteinG: round0(sum.proteinG),
    carbsG: round0(sum.carbsG),
    fatG: round0(sum.fatG),
  };
}

export function itemsHaveNutrition(items: Pick<MealItem, "kcal">[]): boolean {
  return items.some((item) => item.kcal > 0);
}

export function formatQty(qty: number): string {
  const fractions: [number, string][] = [
    [0.125, "1/8"],
    [1 / 6, "1/6"],
    [0.25, "1/4"],
    [1 / 3, "1/3"],
    [0.5, "1/2"],
    [2 / 3, "2/3"],
    [0.75, "3/4"],
  ];
  for (const [value, label] of fractions) {
    if (Math.abs(qty - value) < 1e-6) return label;
  }
  const integer = Math.round(qty);
  if (Math.abs(qty - integer) < 1e-6) return String(integer);
  const one = Math.round(qty * 10) / 10;
  if (Math.abs(qty - one) < 1e-6) return String(one);
  return String(Math.round(qty * 100) / 100);
}

export function normalizeUnit(raw: string): string {
  const key = raw.trim().toLowerCase().replace(/\./g, "");
  return UNIT_ALIASES[key] ?? "";
}

export function parsePortion(portion: string): ParsedPortion | null {
  const text = portion.trim();
  if (!text) return null;
  const unicodeClass = Object.keys(UNICODE_FRACTIONS).join("");
  const mixed = text.match(/(\d+)\s+(\d+)\s*\/\s*(\d+)/);
  if (mixed && mixed.index != null) {
    const denom = Number(mixed[3]);
    if (denom > 0) {
      return withUnit(text, Number(mixed[1]) + Number(mixed[2]) / denom, mixed.index, mixed.index + mixed[0].length);
    }
  }
  const fraction = text.match(/(\d+)\s*\/\s*(\d+)/);
  if (fraction && fraction.index != null) {
    const denom = Number(fraction[2]);
    if (denom > 0) {
      return withUnit(text, Number(fraction[1]) / denom, fraction.index, fraction.index + fraction[0].length);
    }
  }
  const uni = text.match(new RegExp(`(\\d+)?\\s*([${unicodeClass}])`));
  if (uni && uni.index != null && UNICODE_FRACTIONS[uni[2]] != null) {
    const whole = uni[1] ? Number(uni[1]) : 0;
    return withUnit(text, whole + UNICODE_FRACTIONS[uni[2]], uni.index, uni.index + uni[0].length);
  }
  const decimal = text.match(/(\d+\.?\d*|\.\d+)/);
  if (decimal && decimal.index != null) {
    const qty = Number(decimal[1]);
    if (!Number.isFinite(qty) || qty < 0) return null;
    return withUnit(text, qty, decimal.index, decimal.index + decimal[0].length);
  }
  return null;
}

function withUnit(text: string, qty: number, start: number, end: number): ParsedPortion {
  const after = text.slice(end);
  const unitMatch = after.match(/^\s*([A-Za-zµμ]+)/);
  const unit = unitMatch ? normalizeUnit(unitMatch[1]) : "";
  return { qty, unit, numberStart: start, numberEnd: end };
}

export function rewritePortion(portion: string, qty: number): string {
  const parsed = parsePortion(portion);
  const qtyText = formatQty(qty);
  if (!parsed) return portion.trim() ? `${qtyText} ${portion.trim()}` : qtyText;
  return portion.slice(0, parsed.numberStart) + qtyText + portion.slice(parsed.numberEnd);
}

export function sameUnit(a: string, b: string): boolean {
  return normalizeUnit(a) === normalizeUnit(b);
}

export function newItemId(): string {
  return `item-${Math.random().toString(36).slice(2, 10)}`;
}

export function makeItem(
  input: Partial<MealItem> & Pick<MealItem, "name">,
  id = newItemId(),
): MealItem {
  const macros = {
    kcal: input.kcal ?? 0,
    proteinG: input.proteinG ?? 0,
    carbsG: input.carbsG ?? 0,
    fatG: input.fatG ?? 0,
  };
  const parsed = parsePortion(input.portion ?? "");
  return {
    id,
    name: input.name,
    portion: input.portion ?? "",
    ...macros,
    baseQty: input.baseQty !== undefined ? input.baseQty : (parsed && parsed.qty > 0 ? parsed.qty : null),
    baseUnit: input.baseUnit !== undefined ? input.baseUnit : (parsed?.unit ?? ""),
    base: input.base ?? { ...macros },
  };
}

export function applyPortionChange(item: MealItem, newPortion: string): { item: MealItem; scaled: boolean } {
  const next = parsePortion(newPortion);
  if (
    next &&
    item.baseQty != null &&
    item.baseQty > 0 &&
    next.qty >= 0 &&
    sameUnit(next.unit, item.baseUnit) &&
    item.base.kcal + item.base.proteinG + item.base.carbsG + item.base.fatG > 0
  ) {
    const scaled = scaleMacros(item.base, next.qty / item.baseQty);
    return {
      item: { ...item, portion: newPortion, ...scaled },
      scaled: true,
    };
  }
  return { item: { ...item, portion: newPortion }, scaled: false };
}

export function applyQtyChange(item: MealItem, qty: number): { item: MealItem; scaled: boolean } {
  if (!Number.isFinite(qty) || qty < 0) return { item, scaled: false };
  return applyPortionChange(item, rewritePortion(item.portion, qty));
}

export function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export function itemIdentity(item: { name: string; portion: string }): { name: string; unit: string; qty: number | null } {
  const parsed = parsePortion(item.portion);
  return { name: normalizeName(item.name), unit: parsed?.unit ?? "", qty: parsed?.qty ?? null };
}

export function basisFrom(description: string, items: { name: string; portion: string }[]): RecalcBasis {
  return {
    description: description.trim(),
    items: items.filter((item) => item.name.trim()).map(itemIdentity),
  };
}

export function needsAiRecalc(
  description: string,
  items: MealItem[],
  basis: RecalcBasis | null,
): boolean {
  const named = items.filter((item) => item.name.trim());
  if (!basis) {
    return named.some((item) => item.name.trim() && item.kcal <= 0);
  }
  const current = basisFrom(description, named);
  if (current.description !== basis.description) return true;
  if (current.items.length > basis.items.length) return true;
  if (current.items.some((item, i) => item.name !== basis.items[i]?.name || item.unit !== basis.items[i]?.unit)) {
    return true;
  }
  // A quantity change on an item with no per-item nutrition cannot be scaled locally.
  return named.some((item, i) => {
    if (item.kcal > 0) return false;
    const now = parsePortion(item.portion);
    const was = basis.items[i]?.qty;
    if (!now || was == null) return false;
    return Math.abs(now.qty - was) > 1e-9;
  });
}

export type SaveMacros = { stale: true } | { stale: false; totals: MacroTotals };

/** Totals to persist. If the estimate is stale, the caller must re-run it before saving. */
export function macrosForSave(items: MealItem[], fallback: MacroTotals, stale: boolean): SaveMacros {
  if (stale) return { stale: true };
  if (itemsHaveNutrition(items)) return { stale: false, totals: sumItemTotals(items) };
  return { stale: false, totals: { kcal: round0(fallback.kcal), proteinG: round0(fallback.proteinG), carbsG: round0(fallback.carbsG), fatG: round0(fallback.fatG) } };
}

export function portionsLine(items: MealItem[]): string {
  return items
    .filter((item) => item.name.trim())
    .map((item) => (item.portion.trim() ? `${item.name.trim()} (${item.portion.trim()})` : item.name.trim()))
    .join(", ")
    .slice(0, 400);
}

export function titleFromItems(items: MealItem[], fallback: string): string {
  const names = items.map((item) => item.name.trim()).filter(Boolean);
  if (!names.length) return fallback;
  if (fallback.trim()) return fallback;
  return names.join(", ").slice(0, 200);
}

export function mergeEstimateKeepingQuantities(
  previous: MealItem[],
  incoming: { name: string; portion: string; kcal: number; proteinG: number; carbsG: number; fatG: number }[],
): MealItem[] {
  const unused = incoming.map((item, index) => ({ item, index, taken: false }));
  const merged: MealItem[] = [];

  for (const prev of previous) {
    if (!prev.name.trim()) continue;
    const key = normalizeName(prev.name);
    const match = unused.find((entry) => !entry.taken && normalizeName(entry.item.name) === key);
    if (match) {
      match.taken = true;
      const incomingQty = parsePortion(match.item.portion);
      const prevQty = parsePortion(prev.portion);
      let macros: MacroTotals = {
        kcal: match.item.kcal,
        proteinG: match.item.proteinG,
        carbsG: match.item.carbsG,
        fatG: match.item.fatG,
      };
      if (
        prevQty &&
        incomingQty &&
        prevQty.qty > 0 &&
        incomingQty.qty > 0 &&
        sameUnit(prevQty.unit, incomingQty.unit) &&
        Math.abs(prevQty.qty - incomingQty.qty) > 1e-9
      ) {
        macros = scaleMacros(macros, prevQty.qty / incomingQty.qty);
      }
      merged.push(
        makeItem(
          {
            name: prev.name,
            portion: prev.portion || match.item.portion,
            ...macros,
          },
          prev.id,
        ),
      );
    } else {
      merged.push(prev);
    }
  }

  for (const entry of unused) {
    if (entry.taken) continue;
    merged.push(makeItem(entry.item));
  }
  return merged;
}

const NAMED_PORTION = /([^,;]+?)\s*\(([^)]+)\)/g;

export function parsePortionList(portions: string): { name: string; portion: string }[] {
  const text = portions.trim();
  if (!text) return [];
  const items: { name: string; portion: string }[] = [];
  let match: RegExpExecArray | null;
  const re = new RegExp(NAMED_PORTION.source, "g");
  while ((match = re.exec(text))) {
    const name = match[1].trim().replace(/^[,;]\s*/, "");
    const portion = match[2].trim();
    if (name) items.push({ name, portion });
  }
  return items;
}

export function itemsFromSavedMeal(
  meal: Pick<FoodLog, "foods" | "portions" | "kcal" | "proteinG" | "carbsG" | "fatG">,
): MealItem[] {
  const parsed = parsePortionList(meal.portions ?? "");
  const totals = { kcal: meal.kcal, proteinG: meal.proteinG, carbsG: meal.carbsG, fatG: meal.fatG };
  if (parsed.length === 0) {
    return [makeItem({ name: meal.foods || "Meal", portion: meal.portions ?? "", ...totals })];
  }
  if (parsed.length === 1) {
    return [makeItem({ ...parsed[0], ...totals })];
  }
  return parsed.map((item) => makeItem({ ...item, kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 }));
}

export function estimateItemsLine(items: { name: string; portion: string }[]): string {
  const named = items.filter((item) => item.name.trim());
  if (!named.length) return "";
  return (
    "The person has already listed these items and amounts — keep these amounts exactly, and estimate nutrition for each:\n" +
    named.map((item, i) => `${i + 1}. ${item.name.trim()}${item.portion.trim() ? ` — ${item.portion.trim()}` : ""}`).join("\n")
  );
}
