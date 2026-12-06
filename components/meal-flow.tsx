"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, ChevronLeft, ImagePlus, Loader2, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client";
import { rememberSavedMeal } from "@/lib/food-safety";
import { resizeImage } from "@/lib/image";
import {
  applyPortionChange,
  applyQtyChange,
  basisFrom,
  itemsFromSavedMeal,
  itemsHaveNutrition,
  macrosForSave,
  makeItem,
  mergeEstimateKeepingQuantities,
  needsAiRecalc,
  parsePortion,
  portionsLine,
  sumItemTotals,
  type MealItem,
  type RecalcBasis,
} from "@/lib/meal-recalc";
import { CONFIDENCE, MEAL_LABELS, MEAL_TYPES, type Confidence, type FoodLog, type MealType } from "@/lib/types";

type Item = { name: string; portion: string; kcal: number; proteinG: number; carbsG: number; fatG: number };
type Estimate = {
  title: string;
  items: Item[];
  totals: { kcal: number; proteinG: number; carbsG: number; fatG: number };
  confidence: Confidence;
  notes: string;
  model: string;
};

type Form = {
  time: string;
  mealType: MealType;
  foods: string;
  portions: string;
  kcal: string;
  proteinG: string;
  carbsG: string;
  fatG: string;
  confidence: Confidence;
  note: string;
};

const BLANK: Form = {
  time: "08:00",
  mealType: "breakfast",
  foods: "",
  portions: "",
  kcal: "",
  proteinG: "",
  carbsG: "",
  fatG: "",
  confidence: "medium",
  note: "",
};

const FIELD = "h-12 text-base";
const SELECT =
  "h-12 w-full rounded-lg border border-input bg-transparent px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function defaultMealType(hour: number): MealType {
  if (hour < 11) return "breakfast";
  if (hour < 16) return "lunch";
  if (hour < 21) return "dinner";
  return "snack";
}

function fallbackTotals(form: Form) {
  return {
    kcal: Number(form.kcal) || 0,
    proteinG: Number(form.proteinG) || 0,
    carbsG: Number(form.carbsG) || 0,
    fatG: Number(form.fatG) || 0,
  };
}

function formWithItems(form: Form, items: MealItem[], estimate?: Estimate | null): Form {
  const totals = itemsHaveNutrition(items) ? sumItemTotals(items) : estimate ? estimate.totals : fallbackTotals(form);
  return {
    ...form,
    foods: form.foods.trim() ? form.foods : (estimate?.title ?? form.foods),
    portions: portionsLine(items) || form.portions,
    kcal: String(totals.kcal),
    proteinG: String(totals.proteinG),
    carbsG: String(totals.carbsG),
    fatG: String(totals.fatG),
    confidence: estimate?.confidence ?? form.confidence,
    note: estimate
      ? form.note
      : form.note,
  };
}

/** Keeps the sheet exactly as tall as what the iPhone shows, so the footer rides above the keyboard. */
function useVisualViewport(active: boolean) {
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    if (!active) return;
    const vv = window.visualViewport;
    const update = () => setBox(vv ? { top: vv.offsetTop, height: vv.height } : null);
    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      document.body.style.overflow = prev;
    };
  }, [active]);
  return box;
}

export function MealFlow({
  open,
  date,
  meal,
  onClose,
  onSaved,
}: {
  open: boolean;
  date: string;
  meal: FoodLog | null;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const box = useVisualViewport(open);
  const [step, setStep] = useState<"capture" | "text" | "review">("capture");
  const [form, setForm] = useState<Form>(BLANK);
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState<{ blob: Blob; base64: string; url: string } | null>(null);
  const [existingPhotoId, setExistingPhotoId] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [items, setItems] = useState<MealItem[]>([]);
  const [basis, setBasis] = useState<RecalcBasis | null>(null);
  const [busy, setBusy] = useState<"resize" | "estimate" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const itemsRef = useRef<MealItem[]>([]);
  const formRef = useRef<Form>(BLANK);
  const descriptionRef = useRef("");
  itemsRef.current = items;
  formRef.current = form;
  descriptionRef.current = description;

  useEffect(() => {
    if (!open) return;
    setError(null);
    setBusy(null);
    setEstimate(null);
    setDescription("");
    setPhoto(null);
    if (meal) {
      const nextItems = itemsFromSavedMeal(meal);
      setStep("review");
      setExistingPhotoId(meal.photoId ?? null);
      setItems(nextItems);
      setBasis(basisFrom("", nextItems));
      setForm({
        time: meal.time,
        mealType: meal.mealType,
        foods: meal.foods,
        portions: meal.portions ?? portionsLine(nextItems),
        kcal: String(meal.kcal),
        proteinG: String(meal.proteinG),
        carbsG: String(meal.carbsG),
        fatG: String(meal.fatG),
        confidence: meal.confidence,
        note: meal.note ?? "",
      });
    } else {
      const now = new Date();
      setStep("capture");
      setExistingPhotoId(null);
      setItems([]);
      setBasis(null);
      setForm({ ...BLANK, time: now.toTimeString().slice(0, 5), mealType: defaultMealType(now.getHours()) });
    }
  }, [open, meal]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [step]);

  useEffect(() => {
    return () => {
      if (photo) URL.revokeObjectURL(photo.url);
    };
  }, [photo]);

  const set = useCallback(<K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value })), []);

  function commitItems(next: MealItem[], extra?: Partial<Form>) {
    setItems(next);
    setForm((f) => {
      const totals = itemsHaveNutrition(next) ? sumItemTotals(next) : null;
      return {
        ...f,
        ...extra,
        portions: portionsLine(next) || f.portions,
        ...(totals
          ? {
              kcal: String(totals.kcal),
              proteinG: String(totals.proteinG),
              carbsG: String(totals.carbsG),
              fatG: String(totals.fatG),
            }
          : {}),
      };
    });
  }

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy("resize");
    try {
      const small = await resizeImage(file, 1024, 0.8);
      setPhoto({ blob: small.blob, base64: small.base64, url: URL.createObjectURL(small.blob) });
      setEstimate(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not use that photo.");
    } finally {
      setBusy(null);
    }
  }

  async function requestEstimate(currentItems: MealItem[], currentForm: Form, currentDescription: string, currentPhoto: typeof photo) {
    const listed = currentItems.filter((item) => item.name.trim()).map((item) => ({ name: item.name.trim(), portion: item.portion.trim() }));
    if (!currentPhoto && currentDescription.trim().length < 3 && listed.length === 0) {
      throw new Error("Type what you ate first.");
    }
    const result = await api<Estimate>("/api/v1/estimate", {
      method: "POST",
      body: JSON.stringify({
        ...(currentPhoto ? { image: currentPhoto.base64, mime: "image/jpeg" } : {}),
        description: currentDescription,
        mealType: currentForm.mealType,
        date,
        ...(listed.length ? { items: listed } : {}),
      }),
    });
    const nextItems = currentItems.some((item) => item.name.trim())
      ? mergeEstimateKeepingQuantities(currentItems, result.items)
      : result.items.map((item) => makeItem(item));
    const source = currentPhoto ? "photo" : "text";
    const aiNote = `AI ${source} estimate${result.notes ? `: ${result.notes}` : ""}`.slice(0, 300);
    const keepNote = currentForm.note.trim() && !currentForm.note.startsWith("AI ");
    const nextForm: Form = {
      ...formWithItems({ ...currentForm, foods: result.title, note: keepNote ? currentForm.note : aiNote }, nextItems, result),
    };
    return { result, nextItems, nextForm };
  }

  async function runEstimate() {
    setError(null);
    setBusy("estimate");
    try {
      const { result, nextItems, nextForm } = await requestEstimate(itemsRef.current, formRef.current, descriptionRef.current, photo);
      setEstimate(result);
      setItems(nextItems);
      setForm(nextForm);
      setBasis(basisFrom(descriptionRef.current, nextItems));
      setStep("review");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The estimate failed.");
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    setError(null);
    let currentItems = itemsRef.current;
    let currentForm = formRef.current;
    const stale = needsAiRecalc(descriptionRef.current, currentItems, basis);
    if (stale) {
      setBusy("estimate");
      try {
        const { result, nextItems, nextForm } = await requestEstimate(currentItems, currentForm, descriptionRef.current, photo);
        setEstimate(result);
        setItems(nextItems);
        setForm(nextForm);
        setBasis(basisFrom(descriptionRef.current, nextItems));
        currentItems = nextItems;
        currentForm = nextForm;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Recalculate the meal before saving.");
        setBusy(null);
        return;
      }
    }
    const macros = macrosForSave(currentItems, fallbackTotals(currentForm), false);
    if (macros.stale) {
      setError("Recalculate the meal before saving.");
      setBusy(null);
      return;
    }
    setBusy("save");
    try {
      const body = new FormData();
      body.set("date", date);
      body.set("time", currentForm.time);
      body.set("mealType", currentForm.mealType);
      body.set("foods", currentForm.foods || portionsLine(currentItems) || "Meal");
      body.set("portions", portionsLine(currentItems) || currentForm.portions);
      body.set("kcal", String(macros.totals.kcal));
      body.set("proteinG", String(macros.totals.proteinG));
      body.set("carbsG", String(macros.totals.carbsG));
      body.set("fatG", String(macros.totals.fatG));
      body.set("confidence", currentForm.confidence);
      body.set("note", currentForm.note);
      if (photo) body.set("photo", new File([photo.blob], "meal.jpg", { type: "image/jpeg" }));
      const saved = await api<FoodLog>(meal ? `/api/v1/food/${meal.id}` : "/api/v1/food", { method: meal ? "PATCH" : "POST", body });
      if (saved?.id) rememberSavedMeal(saved);
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the meal.");
      setBusy(null);
    }
  }

  if (!open) return null;

  const reviewing = step === "review";
  const canBack = reviewing && !meal;
  const typing = step === "text";
  const title = meal ? "Edit meal" : reviewing ? (estimate || items.length ? "Check the estimate" : "Meal details") : typing ? "Type the meal" : "Add meal";
  const stale = reviewing && needsAiRecalc(description, items, basis);
  const liveTotals = itemsHaveNutrition(items) ? sumItemTotals(items) : fallbackTotals(form);
  const showItems = reviewing && (items.length > 0 || Boolean(estimate) || Boolean(meal));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-x-0 z-[60] flex flex-col bg-background"
      style={{ top: box?.top ?? 0, height: box ? `${box.height}px` : "100dvh" }}
    >
      <div className="mx-auto flex h-full w-full max-w-lg min-h-0 flex-col">
        <header className="chrome flex items-center gap-1 border-b px-2 pt-[max(0.25rem,env(safe-area-inset-top))] pb-1">
          <button
            type="button"
            onClick={canBack || typing ? () => setStep("capture") : onClose}
            aria-label={canBack || typing ? "Back" : "Close"}
            className="inline-flex min-h-12 min-w-12 items-center gap-1 rounded-full pr-3 pl-2 text-base font-medium text-primary active:bg-muted"
          >
            {canBack || typing ? <ChevronLeft className="size-6" /> : <X className="size-6" />}
            {canBack || typing ? "Back" : "Close"}
          </button>
          <h2 className="flex-1 pr-14 text-center font-heading text-xl leading-none">{title}</h2>
        </header>

        <div ref={scroller} className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 py-4">
          {error ? (
            <p role="alert" className="mb-3 rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          ) : null}

          {typing ? (
            <div className="grid gap-4">
              <div className="grid gap-1.5">
                <Label htmlFor="typed">What did you eat?</Label>
                <Textarea
                  id="typed"
                  rows={6}
                  autoFocus
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Large pizza with tuna, sweetcorn and mushrooms, 3 glasses of Prosecco"
                  className="min-h-36 text-base"
                />
                <p className="text-sm text-muted-foreground">Add amounts if you know them (grams, pieces, glasses). Then tap Estimate.</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="mt3">Meal</Label>
                  <select id="mt3" className={SELECT} value={form.mealType} onChange={(e) => set("mealType", e.target.value as MealType)}>
                    {MEAL_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {MEAL_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="tm3">Time</Label>
                  <Input id="tm3" type="time" className={FIELD} value={form.time} onChange={(e) => set("time", e.target.value)} />
                </div>
              </div>
              <button
                type="button"
                className="min-h-12 text-center text-base text-primary underline-offset-4 active:underline"
                onClick={() => {
                  setError(null);
                  setStep("review");
                }}
              >
                Enter the numbers myself
              </button>
            </div>
          ) : !reviewing ? (
            <div className="grid gap-4">
              <div className="grid grid-cols-2 gap-3">
                <PickButton label="Take photo" capture icon={<Camera className="size-6" />} onFile={pick} disabled={busy !== null} />
                <PickButton label="Choose photo" icon={<ImagePlus className="size-6" />} onFile={pick} disabled={busy !== null} />
              </div>
              {busy === "resize" ? (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> Preparing photo…
                </p>
              ) : null}
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo.url} alt="Your meal" className="max-h-72 w-full rounded-2xl bg-muted object-cover" />
              ) : (
                <p className="rounded-2xl bg-muted px-4 py-6 text-center text-sm text-muted-foreground">
                  Photograph the plate from above, with the whole meal in view.
                </p>
              )}
              <div className="grid gap-1.5">
                <Label htmlFor="describe">Describe it (optional, makes it more accurate)</Label>
                <Textarea
                  id="describe"
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="400 g can of fava beans, 20 ml olive oil, 4 slices of sourdough, no meat"
                  className="min-h-28 text-base"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="mt">Meal</Label>
                  <select id="mt" className={SELECT} value={form.mealType} onChange={(e) => set("mealType", e.target.value as MealType)}>
                    {MEAL_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {MEAL_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="tm">Time</Label>
                  <Input id="tm" type="time" className={FIELD} value={form.time} onChange={(e) => set("time", e.target.value)} />
                </div>
              </div>
              <button
                type="button"
                className="min-h-12 text-center text-base text-primary underline-offset-4 active:underline"
                onClick={() => {
                  setError(null);
                  setStep("text");
                }}
              >
                No photo? Type the meal in
              </button>
            </div>
          ) : (
            <div className="grid gap-4">
              {photo || existingPhotoId ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photo ? photo.url : `/api/v1/media/${existingPhotoId}`}
                  alt="Your meal"
                  className="h-36 w-full rounded-2xl bg-muted object-cover"
                />
              ) : null}
              <div className="grid gap-1.5">
                <Label htmlFor="review-desc">Description</Label>
                <Textarea
                  id="review-desc"
                  rows={3}
                  className="min-h-20 text-base"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Add or change details, then Recalculate"
                />
              </div>

              {showItems ? (
                <section className="grid gap-2">
                  <p className="text-xs text-muted-foreground uppercase">
                    {estimate ? `Items · ${estimate.confidence} confidence` : "Items"}
                  </p>
                  <ul className="grid gap-2">
                    {items.map((item) => {
                      const parsed = parsePortion(item.portion);
                      return (
                        <li key={item.id} className="rounded-2xl bg-card p-3 ring-1 ring-border">
                          <div className="flex items-start gap-2">
                            <Input
                              aria-label="Item name"
                              className={`${FIELD} min-w-0 flex-1`}
                              value={item.name}
                              placeholder="Food"
                              onChange={(e) =>
                                commitItems(items.map((row) => (row.id === item.id ? { ...row, name: e.target.value } : row)))
                              }
                            />
                            <button
                              type="button"
                              aria-label={`Remove ${item.name || "item"}`}
                              className="inline-flex size-12 shrink-0 items-center justify-center rounded-lg text-muted-foreground active:bg-muted"
                              onClick={() => commitItems(items.filter((row) => row.id !== item.id))}
                            >
                              <Trash2 className="size-5" />
                            </button>
                          </div>
                          <div className="mt-2 grid grid-cols-[7.5rem_1fr] gap-2">
                            <div className="grid gap-1.5">
                              <Label>Qty</Label>
                              <Input
                                aria-label={`${item.name || "Item"} quantity`}
                                inputMode="decimal"
                                enterKeyHint="done"
                                className={`${FIELD} num`}
                                value={parsed ? String(parsed.qty) : ""}
                                placeholder="0"
                                onChange={(e) => {
                                  const raw = e.target.value.trim();
                                  if (raw === "") {
                                    commitItems(items.map((row) => (row.id === item.id ? { ...row, portion: rewriteKeepUnit(item.portion, "") } : row)));
                                    return;
                                  }
                                  const qty = Number(raw);
                                  if (!Number.isFinite(qty) || qty < 0) return;
                                  commitItems(items.map((row) => (row.id === item.id ? applyQtyChange(row, qty).item : row)));
                                }}
                              />
                            </div>
                            <div className="grid gap-1.5">
                              <Label>Portion</Label>
                              <Input
                                aria-label={`${item.name || "Item"} portion`}
                                className={FIELD}
                                value={item.portion}
                                placeholder="150 g"
                                onChange={(e) =>
                                  commitItems(items.map((row) => (row.id === item.id ? applyPortionChange(row, e.target.value).item : row)))
                                }
                              />
                            </div>
                          </div>
                          <p className="num mt-2 text-sm text-muted-foreground">
                            {Math.round(item.kcal)} kcal · P {item.proteinG} · C {item.carbsG} · F {item.fatG}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-12 text-base"
                    onClick={() => commitItems([...items, makeItem({ name: "", portion: "" })])}
                  >
                    <Plus className="size-4" /> Add item
                  </Button>
                  {estimate?.notes ? <p className="text-sm text-muted-foreground">{estimate.notes}</p> : null}
                </section>
              ) : null}

              <section className="rounded-2xl bg-blue-50 p-3 ring-1 ring-blue-200 dark:bg-blue-950/40 dark:ring-blue-900">
                <p className="text-xs uppercase text-blue-800 dark:text-blue-300">Meal total</p>
                <p className="num mt-1 font-heading text-3xl leading-none text-blue-900 dark:text-blue-100">
                  {liveTotals.kcal} <span className="text-xl font-medium">kcal</span>
                </p>
                <p className="num mt-2 text-sm text-blue-800 dark:text-blue-300">
                  P {liveTotals.proteinG} · C {liveTotals.carbsG} · F {liveTotals.fatG}
                </p>
                <p className="mt-2 text-xs text-blue-800/80 dark:text-blue-300/80">
                  Totals update as you change quantities.
                </p>
              </section>

              {stale ? (
                <section className="rounded-2xl bg-blue-50 p-3 ring-1 ring-blue-200 dark:bg-blue-950/40 dark:ring-blue-900">
                  <p className="text-sm text-blue-900 dark:text-blue-100">
                    A name, new item, portion unit or the description changed. Recalculate to refresh the estimate. Quantity edits already update the totals.
                  </p>
                  <Button className="mt-3 h-12 w-full text-base" onClick={() => void runEstimate()} disabled={busy !== null}>
                    {busy === "estimate" ? (
                      <>
                        <Loader2 className="size-4 animate-spin" /> Estimating…
                      </>
                    ) : (
                      <>
                        <RefreshCw className="size-4" /> Recalculate
                      </>
                    )}
                  </Button>
                </section>
              ) : null}

              <div className="grid gap-1.5">
                <Label htmlFor="foods">What you ate</Label>
                <Textarea id="foods" rows={3} className="min-h-20 text-base" value={form.foods} onChange={(e) => set("foods", e.target.value)} />
              </div>
              {!showItems ? (
                <div className="grid grid-cols-2 gap-3">
                  <Num label="kcal" value={form.kcal} onChange={(v) => set("kcal", v)} />
                  <Num label="Protein g" value={form.proteinG} onChange={(v) => set("proteinG", v)} />
                  <Num label="Carbs g" value={form.carbsG} onChange={(v) => set("carbsG", v)} />
                  <Num label="Fat g" value={form.fatG} onChange={(v) => set("fatG", v)} />
                </div>
              ) : null}
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="mt2">Meal</Label>
                  <select id="mt2" className={SELECT} value={form.mealType} onChange={(e) => set("mealType", e.target.value as MealType)}>
                    {MEAL_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {MEAL_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="tm2">Time</Label>
                  <Input id="tm2" type="time" className={FIELD} value={form.time} onChange={(e) => set("time", e.target.value)} />
                </div>
              </div>
              {!showItems ? (
                <div className="grid gap-1.5">
                  <Label htmlFor="pt">Portions</Label>
                  <Input id="pt" className={FIELD} value={form.portions} onChange={(e) => set("portions", e.target.value)} placeholder="2 eggs, 150 g rice" />
                </div>
              ) : null}
              <div className="grid gap-1.5">
                <Label htmlFor="cf">Confidence</Label>
                <select id="cf" className={SELECT} value={form.confidence} onChange={(e) => set("confidence", e.target.value as Confidence)}>
                  {CONFIDENCE.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="nt">Note</Label>
                <Input id="nt" className={FIELD} value={form.note} onChange={(e) => set("note", e.target.value)} />
              </div>
            </div>
          )}
        </div>

        <footer className="chrome grid grid-cols-2 gap-3 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button variant="outline" className="h-12 text-base" onClick={onClose} disabled={busy === "save"}>
            Cancel
          </Button>
          {reviewing ? (
            <Button
              className="h-12 text-base"
              onClick={() => void save()}
              disabled={(!form.foods.trim() && !items.some((item) => item.name.trim())) || busy === "save" || busy === "estimate"}
            >
              {busy === "estimate" ? "Recalculating…" : busy === "save" ? "Saving…" : stale ? "Recalculate & save" : "Save meal"}
            </Button>
          ) : (
            <Button
              className="h-12 text-base"
              onClick={() => void runEstimate()}
              disabled={busy !== null || (!photo && description.trim().length < 3)}
            >
              {busy === "estimate" ? (
                <>
                  <Loader2 className="size-4 animate-spin" /> Estimating…
                </>
              ) : (
                "Estimate"
              )}
            </Button>
          )}
        </footer>
      </div>
    </div>
  );
}

function rewriteKeepUnit(portion: string, nextNumber: string) {
  if (!nextNumber) {
    const parsed = parsePortion(portion);
    if (!parsed) return "";
    return portion.slice(0, parsed.numberStart) + portion.slice(parsed.numberEnd).trimStart();
  }
  return portion;
}

function PickButton({
  label,
  icon,
  capture,
  onFile,
  disabled,
}: {
  label: string;
  icon: React.ReactNode;
  capture?: boolean;
  onFile: (file: File | undefined) => void;
  disabled?: boolean;
}) {
  return (
    <label
      className={`flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl bg-card px-3 text-base font-medium ring-1 ring-border active:bg-muted ${disabled ? "pointer-events-none opacity-50" : ""}`}
    >
      {icon}
      {label}
      <input
        type="file"
        accept="image/*"
        {...(capture ? { capture: "environment" as const } : {})}
        className="sr-only"
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </label>
  );
}

function Num({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = `n-${label.replace(/\W+/g, "")}`;
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} inputMode="decimal" enterKeyHint="done" className={`${FIELD} num`} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
