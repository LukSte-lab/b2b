import { describe, expect, it } from "vitest";
import { buildPrompt } from "../lib/ai/meal-estimate";
import {
  applyPortionChange,
  applyQtyChange,
  basisFrom,
  estimateItemsLine,
  formatQty,
  itemsFromSavedMeal,
  macrosForSave,
  makeItem,
  mergeEstimateKeepingQuantities,
  needsAiRecalc,
  parsePortion,
  parsePortionList,
  portionsLine,
  rewritePortion,
  scaleMacros,
  sumItemTotals,
} from "../lib/meal-recalc";

function rice(portion = "150 g") {
  return makeItem({
    name: "Rice",
    portion,
    kcal: 195,
    proteinG: 4,
    carbsG: 43,
    fatG: 0.4,
  });
}

function eggs(portion = "2") {
  return makeItem({
    name: "Eggs",
    portion,
    kcal: 156,
    proteinG: 13,
    carbsG: 1.2,
    fatG: 11,
  });
}

describe("parsePortion", () => {
  it("reads grams, decimals, fractions and units", () => {
    expect(parsePortion("150 g")).toMatchObject({ qty: 150, unit: "g" });
    expect(parsePortion("150g")).toMatchObject({ qty: 150, unit: "g" });
    expect(parsePortion("1.5 cups")).toMatchObject({ qty: 1.5, unit: "cup" });
    expect(parsePortion("1/2")).toMatchObject({ qty: 0.5, unit: "" });
    expect(parsePortion("½ avocado")).toMatchObject({ qty: 0.5, unit: "" });
    expect(parsePortion("1 1/2 cups")).toMatchObject({ qty: 1.5, unit: "cup" });
    expect(parsePortion("20 ml olive oil")).toMatchObject({ qty: 20, unit: "ml" });
    expect(parsePortion("1 tbsp")).toMatchObject({ qty: 1, unit: "tbsp" });
    expect(parsePortion("3 slices")).toMatchObject({ qty: 3, unit: "slice" });
    expect(parsePortion("400 g can")).toMatchObject({ qty: 400, unit: "g" });
    expect(parsePortion("plain rice")).toBeNull();
  });

  it("rewrites the number and keeps the rest of the portion text", () => {
    expect(rewritePortion("150 g", 180)).toBe("180 g");
    expect(rewritePortion("1/2", 1)).toBe("1");
    expect(rewritePortion("1 tbsp", 2)).toBe("2 tbsp");
    expect(formatQty(0.5)).toBe("1/2");
  });
});

describe("local quantity scaling", () => {
  it("scales one item from its baseline when the quantity changes", () => {
    const item = rice();
    const { item: next, scaled } = applyQtyChange(item, 180);
    expect(scaled).toBe(true);
    expect(next.portion).toBe("180 g");
    expect(next.kcal).toBe(234);
    expect(next.proteinG).toBe(4.8);
    expect(next.carbsG).toBe(51.6);
    expect(next.fatG).toBe(0.5);
  });

  it("returns to the original macros when the quantity is changed back", () => {
    const item = rice();
    const up = applyQtyChange(item, 180).item;
    const back = applyQtyChange(up, 150).item;
    expect(back.kcal).toBe(195);
    expect(back.carbsG).toBe(43);
  });

  it("does not scale when the unit changes", () => {
    const { item, scaled } = applyPortionChange(rice(), "1 cup");
    expect(scaled).toBe(false);
    expect(item.kcal).toBe(195);
    expect(item.portion).toBe("1 cup");
  });

  it("updates meal totals as item quantities change, including add and remove", () => {
    const start = [rice(), eggs()];
    expect(sumItemTotals(start)).toEqual({ kcal: 351, proteinG: 17, carbsG: 44, fatG: 11 });
    const afterRice = [applyQtyChange(start[0], 300).item, start[1]];
    expect(sumItemTotals(afterRice)).toEqual({ kcal: 546, proteinG: 21, carbsG: 87, fatG: 12 });
    const removed = [afterRice[0]];
    expect(sumItemTotals(removed)).toEqual({ kcal: 390, proteinG: 8, carbsG: 86, fatG: 1 });
    const added = [...afterRice, makeItem({ name: "Dates", portion: "2", kcal: 46, proteinG: 0.4, carbsG: 12, fatG: 0 })];
    expect(sumItemTotals(added)).toEqual({ kcal: 592, proteinG: 21, carbsG: 99, fatG: 12 });
  });
});

describe("when an AI re-estimate is needed", () => {
  it("is not needed for a quantity-only edit, and is needed for name, unit, add, or description changes", () => {
    const items = [rice(), eggs()];
    const basis = basisFrom("rice and eggs", items);
    const qtyOnly = [applyQtyChange(items[0], 180).item, items[1]];
    expect(needsAiRecalc("rice and eggs", qtyOnly, basis)).toBe(false);
    expect(needsAiRecalc("rice and eggs with oil", qtyOnly, basis)).toBe(true);
    expect(needsAiRecalc("rice and eggs", [makeItem({ ...items[0], name: "Brown rice" }), items[1]], basis)).toBe(true);
    expect(needsAiRecalc("rice and eggs", [applyPortionChange(items[0], "1 cup").item, items[1]], basis)).toBe(true);
    expect(needsAiRecalc("rice and eggs", [...items, makeItem({ name: "Olive oil", portion: "10 ml" })], basis)).toBe(true);
    expect(needsAiRecalc("rice and eggs", [items[0]], basis)).toBe(false);
  });
});

describe("mergeEstimateKeepingQuantities", () => {
  it("keeps the person's edited quantities and scales the new per-unit nutrition", () => {
    const previous = [applyQtyChange(rice(), 180).item, eggs()];
    const incoming = [
      { name: "Rice", portion: "150 g", kcal: 210, proteinG: 4.5, carbsG: 46, fatG: 0.5 },
      { name: "Eggs", portion: "2", kcal: 160, proteinG: 13, carbsG: 1, fatG: 11 },
    ];
    const merged = mergeEstimateKeepingQuantities(previous, incoming);
    expect(merged).toHaveLength(2);
    expect(merged[0].portion).toBe("180 g");
    expect(merged[0].kcal).toBe(252);
    expect(merged[0].carbsG).toBe(55.2);
    expect(merged[1].portion).toBe("2");
    expect(merged[1].kcal).toBe(160);
  });

  it("keeps an unmatched previous item and appends extra AI items", () => {
    const previous = [rice(), makeItem({ name: "Honey", portion: "10 g", kcal: 30, proteinG: 0, carbsG: 8, fatG: 0 })];
    const incoming = [
      { name: "Rice", portion: "150 g", kcal: 195, proteinG: 4, carbsG: 43, fatG: 0.4 },
      { name: "Olive oil", portion: "5 ml", kcal: 45, proteinG: 0, carbsG: 0, fatG: 5 },
    ];
    const merged = mergeEstimateKeepingQuantities(previous, incoming);
    expect(merged.map((item) => item.name)).toEqual(["Rice", "Honey", "Olive oil"]);
    expect(merged[1].kcal).toBe(30);
    expect(merged[2].kcal).toBe(45);
  });
});

describe("macrosForSave", () => {
  it("refuses to save while the estimate is stale, and otherwise uses summed item totals", () => {
    const items = [applyQtyChange(rice(), 180).item, eggs()];
    expect(macrosForSave(items, { kcal: 351, proteinG: 17, carbsG: 44, fatG: 11 }, true)).toEqual({ stale: true });
    expect(macrosForSave(items, { kcal: 999, proteinG: 1, carbsG: 1, fatG: 1 }, false)).toEqual({
      stale: false,
      totals: { kcal: 390, proteinG: 18, carbsG: 53, fatG: 12 },
    });
  });

  it("falls back to the saved totals when items have no per-item nutrition yet", () => {
    const items = itemsFromSavedMeal({
      foods: "Rice and eggs",
      portions: "Rice (150 g), Eggs (2)",
      kcal: 351,
      proteinG: 17,
      carbsG: 44,
      fatG: 11,
    });
    expect(items).toHaveLength(2);
    expect(items.every((item) => item.kcal === 0)).toBe(true);
    expect(macrosForSave(items, { kcal: 351, proteinG: 17, carbsG: 44, fatG: 11 }, false)).toEqual({
      stale: false,
      totals: { kcal: 351, proteinG: 17, carbsG: 44, fatG: 11 },
    });
    const basis = basisFrom("Rice and eggs", items);
    expect(needsAiRecalc("Rice and eggs", items, basis)).toBe(false);
    expect(needsAiRecalc("Rice and eggs", [applyQtyChange(items[0], 180).item, items[1]], basis)).toBe(true);
  });
});

describe("itemsFromSavedMeal", () => {
  it("parses the Name (portion) list and puts all macros on a single item", () => {
    expect(parsePortionList("Eggs (2), rice (150 g), Olive oil (1 tbsp)")).toEqual([
      { name: "Eggs", portion: "2" },
      { name: "rice", portion: "150 g" },
      { name: "Olive oil", portion: "1 tbsp" },
    ]);
    const one = itemsFromSavedMeal({
      foods: "Chicken salad",
      portions: "Chicken salad (1 bowl)",
      kcal: 478,
      proteinG: 40,
      carbsG: 14,
      fatG: 29,
    });
    expect(one).toHaveLength(1);
    expect(one[0].kcal).toBe(478);
    expect(one[0].portion).toBe("1 bowl");
    const scaled = applyQtyChange(one[0], 2).item;
    expect(scaled.kcal).toBe(956);
  });
});

describe("portionsLine and estimate prompt extras", () => {
  it("writes items back as Name (portion) and lists them for a re-estimate prompt", () => {
    expect(portionsLine([rice("180 g"), eggs()])).toBe("Rice (180 g), Eggs (2)");
    expect(estimateItemsLine([rice("180 g")])).toContain("1. Rice — 180 g");
    expect(estimateItemsLine([rice("180 g")])).toContain("keep these amounts exactly");
  });
});

describe("buildPrompt with listed items", () => {
  it("includes the listed items and amounts in the text prompt", () => {
    const { user, system } = buildPrompt({
      description: "rice and eggs",
      mealType: "breakfast",
      date: "2026-12-06",
      textOnly: true,
      items: [
        { name: "Rice", portion: "180 g" },
        { name: "Eggs", portion: "2" },
      ],
    });
    expect(user).toContain("1. Rice — 180 g");
    expect(user).toContain("2. Eggs — 2");
    expect(system).toContain("JSON object");
  });
});

describe("scaleMacros rounding", () => {
  it("keeps one decimal on items", () => {
    expect(scaleMacros({ kcal: 100, proteinG: 10, carbsG: 10, fatG: 10 }, 1 / 3)).toEqual({
      kcal: 33.3,
      proteinG: 3.3,
      carbsG: 3.3,
      fatG: 3.3,
    });
  });
});
