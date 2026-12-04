"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, ChevronLeft, ImagePlus, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client";
import { resizeImage } from "@/lib/image";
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
  const [busy, setBusy] = useState<"resize" | "estimate" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setBusy(null);
    setEstimate(null);
    setDescription("");
    setPhoto(null);
    if (meal) {
      setStep("review");
      setExistingPhotoId(meal.photoId ?? null);
      setForm({
        time: meal.time,
        mealType: meal.mealType,
        foods: meal.foods,
        portions: meal.portions ?? "",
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

  async function runEstimate() {
    if (!photo && description.trim().length < 3) {
      setError("Type what you ate first.");
      return;
    }
    setError(null);
    setBusy("estimate");
    try {
      const result = await api<Estimate>("/api/v1/estimate", {
        method: "POST",
        body: JSON.stringify({ ...(photo ? { image: photo.base64, mime: "image/jpeg" } : {}), description, mealType: form.mealType, date }),
      });
      setEstimate(result);
      setForm((f) => ({
        ...f,
        foods: result.title,
        portions: result.items.map((i) => (i.portion ? `${i.name} (${i.portion})` : i.name)).join(", ").slice(0, 400),
        kcal: String(result.totals.kcal),
        proteinG: String(result.totals.proteinG),
        carbsG: String(result.totals.carbsG),
        fatG: String(result.totals.fatG),
        confidence: result.confidence,
        note: `AI ${photo ? "photo" : "text"} estimate${result.notes ? `: ${result.notes}` : ""}`.slice(0, 300),
      }));
      setStep("review");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The estimate failed.");
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    setError(null);
    setBusy("save");
    try {
      const body = new FormData();
      body.set("date", date);
      body.set("time", form.time);
      body.set("mealType", form.mealType);
      body.set("foods", form.foods);
      body.set("portions", form.portions);
      body.set("kcal", form.kcal || "0");
      body.set("proteinG", form.proteinG || "0");
      body.set("carbsG", form.carbsG || "0");
      body.set("fatG", form.fatG || "0");
      body.set("confidence", form.confidence);
      body.set("note", form.note);
      if (photo) body.set("photo", new File([photo.blob], "meal.jpg", { type: "image/jpeg" }));
      await api(meal ? `/api/v1/food/${meal.id}` : "/api/v1/food", { method: meal ? "PATCH" : "POST", body });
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
  const title = meal ? "Edit meal" : reviewing ? (estimate ? "Check the estimate" : "Meal details") : typing ? "Type the meal" : "Add meal";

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
              {estimate ? (
                <section className="rounded-2xl bg-card p-3 ring-1 ring-border">
                  <p className="text-xs text-muted-foreground uppercase">AI estimate · {estimate.confidence} confidence</p>
                  <ul className="mt-2 grid gap-1.5">
                    {estimate.items.map((item, i) => (
                      <li key={`${item.name}-${i}`} className="flex items-start justify-between gap-3 text-sm">
                        <span className="min-w-0 break-words">
                          {item.name}
                          {item.portion ? <span className="text-muted-foreground"> · {item.portion}</span> : null}
                        </span>
                        <span className="num shrink-0">{Math.round(item.kcal)} kcal</span>
                      </li>
                    ))}
                  </ul>
                  {estimate.notes ? <p className="mt-2 text-sm text-muted-foreground">{estimate.notes}</p> : null}
                  <p className="mt-2 text-xs text-muted-foreground">Change anything below before you save.</p>
                </section>
              ) : null}
              {photo || existingPhotoId ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photo ? photo.url : `/api/v1/media/${existingPhotoId}`}
                  alt="Your meal"
                  className="h-36 w-full rounded-2xl bg-muted object-cover"
                />
              ) : null}
              <div className="grid gap-1.5">
                <Label htmlFor="foods">What you ate</Label>
                <Textarea id="foods" rows={3} className="min-h-20 text-base" value={form.foods} onChange={(e) => set("foods", e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Num label="kcal" value={form.kcal} onChange={(v) => set("kcal", v)} />
                <Num label="Protein g" value={form.proteinG} onChange={(v) => set("proteinG", v)} />
                <Num label="Carbs g" value={form.carbsG} onChange={(v) => set("carbsG", v)} />
                <Num label="Fat g" value={form.fatG} onChange={(v) => set("fatG", v)} />
              </div>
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
              <div className="grid gap-1.5">
                <Label htmlFor="pt">Portions</Label>
                <Input id="pt" className={FIELD} value={form.portions} onChange={(e) => set("portions", e.target.value)} placeholder="2 eggs, 150 g rice" />
              </div>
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
            <Button className="h-12 text-base" onClick={save} disabled={!form.foods.trim() || busy === "save"}>
              {busy === "save" ? "Saving…" : "Save meal"}
            </Button>
          ) : (
            <Button
              className="h-12 text-base"
              onClick={runEstimate}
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
