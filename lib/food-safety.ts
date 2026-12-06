import type { FoodLog } from "./types";

export const FOOD_SNAPSHOT_KEY = "b2b-food-snapshot-v1";
export const FOOD_OUTBOX_KEY = "b2b-food-outbox-v1";

/** Enough of a meal to restore it if the server row later vanishes. */
export type MealSnapshot = {
  id: string;
  date: string;
  time: string;
  mealType: FoodLog["mealType"];
  foods: string;
  portions: string | null;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  confidence: FoodLog["confidence"];
  note: string | null;
  photoId: string | null;
};

export type FoodOutbox = {
  deletedIds: string[];
  pending: MealSnapshot[];
};

export type FoodStore = {
  snapshot: MealSnapshot[];
  outbox: FoodOutbox;
};

export function emptyOutbox(): FoodOutbox {
  return { deletedIds: [], pending: [] };
}

export function toSnapshot(meal: MealSnapshot): MealSnapshot {
  return {
    id: meal.id,
    date: meal.date,
    time: meal.time,
    mealType: meal.mealType,
    foods: meal.foods,
    portions: meal.portions ?? null,
    kcal: meal.kcal,
    proteinG: meal.proteinG,
    carbsG: meal.carbsG,
    fatG: meal.fatG,
    confidence: meal.confidence,
    note: meal.note ?? null,
    photoId: meal.photoId ?? null,
  };
}

export function upsertSnapshot(snapshot: MealSnapshot[], meals: MealSnapshot[]): MealSnapshot[] {
  const next = snapshot.slice();
  for (const meal of meals) {
    const item = toSnapshot(meal);
    const idx = next.findIndex((row) => row.id === item.id);
    if (idx >= 0) next[idx] = item;
    else next.push(item);
  }
  return next;
}

export function markDeleted(store: FoodStore, id: string): FoodStore {
  return {
    snapshot: store.snapshot.filter((meal) => meal.id !== id),
    outbox: {
      deletedIds: store.outbox.deletedIds.includes(id) ? store.outbox.deletedIds : [...store.outbox.deletedIds, id],
      pending: store.outbox.pending.filter((meal) => meal.id !== id),
    },
  };
}

/** Meals we had confirmed locally, that the server no longer has, and that the user did not delete. */
export function missingConfirmedMeals(server: MealSnapshot[], snapshot: MealSnapshot[], deletedIds: string[]): MealSnapshot[] {
  const serverIds = new Set(server.map((meal) => meal.id));
  const deleted = new Set(deletedIds);
  return snapshot.filter((meal) => meal.id && !serverIds.has(meal.id) && !deleted.has(meal.id) && meal.foods.trim());
}

export function rememberPending(outbox: FoodOutbox, meal: MealSnapshot): FoodOutbox {
  const pending = outbox.pending.filter((row) => row.id !== meal.id);
  pending.push(toSnapshot(meal));
  return { ...outbox, pending };
}

export function clearPending(outbox: FoodOutbox, id: string): FoodOutbox {
  return { ...outbox, pending: outbox.pending.filter((meal) => meal.id !== id) };
}

export function payloadFromSnapshot(meal: MealSnapshot): Record<string, string | number | null> {
  return {
    date: meal.date,
    time: meal.time,
    mealType: meal.mealType,
    foods: meal.foods,
    portions: meal.portions,
    kcal: meal.kcal,
    proteinG: meal.proteinG,
    carbsG: meal.carbsG,
    fatG: meal.fatG,
    confidence: meal.confidence,
    note: meal.note,
  };
}

export function readStore(): FoodStore {
  return { snapshot: readJson(FOOD_SNAPSHOT_KEY, []), outbox: { ...emptyOutbox(), ...readJson(FOOD_OUTBOX_KEY, emptyOutbox()) } };
}

export function writeStore(store: FoodStore) {
  writeJson(FOOD_SNAPSHOT_KEY, store.snapshot);
  writeJson(FOOD_OUTBOX_KEY, store.outbox);
}

export function rememberSavedMeal(meal: MealSnapshot) {
  const store = readStore();
  store.snapshot = upsertSnapshot(store.snapshot, [meal]);
  store.outbox = clearPending(store.outbox, meal.id);
  writeStore(store);
}

export function rememberDeletedMeal(id: string) {
  writeStore(markDeleted(readStore(), id));
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof localStorage === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode */
  }
}
