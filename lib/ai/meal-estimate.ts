import { z } from "zod";
import { CONFIDENCE } from "../types";

/** First model that answers wins. Llama 3.2 Vision needs a one-time licence "agree" request, so Scout goes first. */
export const VISION_MODELS = [
  "@cf/meta/llama-4-scout-17b-16e-instruct",
  "@cf/meta/llama-3.2-11b-vision-instruct",
] as const;

/** Text-only estimates (no photo). Scout first, then a plain text Llama. */
export const TEXT_MODELS = [
  "@cf/meta/llama-4-scout-17b-16e-instruct",
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
] as const;

export type AiBinding = { run(model: string, input: Record<string, unknown>): Promise<unknown> };

const amount = (max: number) => z.coerce.number().finite().min(0).max(max).transform((n) => Math.round(n * 10) / 10);

const ItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  portion: z.string().trim().max(120).optional().default(""),
  kcal: amount(4000),
  proteinG: amount(300),
  carbsG: amount(600),
  fatG: amount(300),
});

export const EstimateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  items: z.array(ItemSchema).max(20).default([]),
  totals: z
    .object({ kcal: amount(6000), proteinG: amount(400), carbsG: amount(800), fatG: amount(400) })
    .optional(),
  confidence: z.preprocess((v) => (typeof v === "string" ? v.toLowerCase().trim() : v), z.enum(CONFIDENCE)).catch("low"),
  notes: z.string().trim().max(400).optional().default(""),
});

export type MealEstimate = {
  title: string;
  items: z.infer<typeof ItemSchema>[];
  totals: { kcal: number; proteinG: number; carbsG: number; fatG: number };
  confidence: (typeof CONFIDENCE)[number];
  notes: string;
};

export function fastingNote(date: string): string {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  if (date <= "2027-01-07") return "He is keeping the Orthodox Christmas fast today: no meat, dairy or eggs. Seafood is fine.";
  if (day === 3 || day === 5) return "Today is a Wednesday/Friday fast day: no meat, dairy or eggs. Seafood is fine.";
  return "Today is not a fast day.";
}

function listedItemsBlock(items?: { name: string; portion: string }[]): string {
  const named = (items ?? []).filter((item) => item.name.trim());
  if (!named.length) return "";
  return (
    "The person has already listed these items and amounts — keep these amounts exactly, and estimate nutrition for each:\n" +
    named.map((item, i) => `${i + 1}. ${item.name.trim()}${item.portion.trim() ? ` — ${item.portion.trim()}` : ""}`).join("\n")
  );
}

export function buildPrompt(input: {
  description: string;
  mealType: string;
  date: string;
  textOnly?: boolean;
  items?: { name: string; portion: string }[];
}): { system: string; user: string } {
  const listed = listedItemsBlock(input.items);
  if (input.textOnly) {
    const system = [
      "You are a careful sports dietitian estimating the nutrition of one meal from the person's written description.",
      "The person lives in Dubai (UAE), so expect Middle Eastern, Balkan and international home cooking and restaurant portions.",
      fastingNote(input.date),
      "Use the amounts the person gives (grams, pieces, glasses, spoons). When an amount is missing, assume a typical single serving and say so in notes. Count cooking oil, tahini, nut butter, dressings, bread and drinks such as wine or prosecco. Do not undercount fat or alcohol.",
      'Reply with ONE JSON object and nothing else: {"title": string, "items": [{"name": string, "portion": string, "kcal": number, "proteinG": number, "carbsG": number, "fatG": number}], "totals": {"kcal": number, "proteinG": number, "carbsG": number, "fatG": number}, "confidence": "high"|"medium"|"low", "notes": string}.',
      "totals must equal the sum of items. Numbers only, no units. confidence is low when portions are not given. notes is one short sentence on the biggest assumption.",
    ].join("\n");
    const user = [
      `Meal type: ${input.mealType}.`,
      `Description of the meal: ${input.description.trim() || "(see the listed items)"}`,
      listed,
      "Return the JSON now.",
    ].filter(Boolean).join("\n");
    return { system, user };
  }
  const system = [
    "You are a careful sports dietitian estimating the nutrition of one meal from a photo.",
    "The person lives in Dubai (UAE), so expect Middle Eastern, Balkan and international home cooking and restaurant portions.",
    fastingNote(input.date),
    "If the person's description conflicts with the photo, the description wins (ingredients, amounts, added oil, what was left out). Every ingredient and amount named in the description must appear as an item, even if it is hard to see.",
    "Estimate portions from plate size, cutlery and packaging. Count cooking oil, tahini, nut butter, dressings and bread. Do not undercount fat.",
    'Reply with ONE JSON object and nothing else: {"title": string, "items": [{"name": string, "portion": string, "kcal": number, "proteinG": number, "carbsG": number, "fatG": number}], "totals": {"kcal": number, "proteinG": number, "carbsG": number, "fatG": number}, "confidence": "high"|"medium"|"low", "notes": string}.',
    "totals must equal the sum of items. Numbers only, no units. confidence is low when the portion or ingredients are unclear. notes is one short sentence on the biggest uncertainty.",
  ].join("\n");
  const user = [
    `Meal type: ${input.mealType}.`,
    input.description.trim() ? `Description from the person (overrides the photo): ${input.description.trim()}` : "No description was given; judge from the photo only.",
    listed,
    "Return the JSON now.",
  ].filter(Boolean).join("\n");
  return { system, user };
}

/** Pull the first JSON object out of a model reply, tolerating code fences and chatter. */
export function extractJson(raw: unknown): unknown {
  if (raw && typeof raw === "object") return raw;
  if (typeof raw !== "string") return null;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}

export function parseEstimate(raw: unknown): MealEstimate | null {
  const json = extractJson(raw);
  const parsed = EstimateSchema.safeParse(json);
  if (!parsed.success) return null;
  const { title, items, totals, confidence, notes } = parsed.data;
  const sum = items.reduce(
    (acc, item) => ({
      kcal: acc.kcal + item.kcal,
      proteinG: acc.proteinG + item.proteinG,
      carbsG: acc.carbsG + item.carbsG,
      fatG: acc.fatG + item.fatG,
    }),
    { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );
  const round = (n: number) => Math.round(n);
  const use = totals && totals.kcal > 0 ? totals : sum;
  if (use.kcal <= 0) return null;
  return {
    title,
    items,
    totals: { kcal: round(use.kcal), proteinG: round(use.proteinG), carbsG: round(use.carbsG), fatG: round(use.fatG) },
    confidence,
    notes,
  };
}

function replyText(result: unknown): unknown {
  if (!result || typeof result !== "object") return result;
  const record = result as Record<string, unknown>;
  if ("response" in record) return record.response;
  const choices = record.choices as { message?: { content?: unknown } }[] | undefined;
  if (choices?.[0]?.message) return choices[0].message.content;
  return result;
}

export class EstimateError extends Error {
  constructor(message: string, readonly status = 502) {
    super(message);
  }
}

export async function estimateMeal(
  ai: AiBinding,
  input: { imageBase64: string; mime: string; description: string; mealType: string; date: string; items?: { name: string; portion: string }[] },
): Promise<MealEstimate & { model: string }> {
  const { system, user } = buildPrompt(input);
  const dataUrl = `data:${input.mime};base64,${input.imageBase64}`;
  let lastError = "The AI did not answer.";
  for (const model of VISION_MODELS) {
    const attempts: Record<string, unknown>[] = [
      {
        messages: [
          { role: "system", content: system },
          { role: "user", content: [{ type: "text", text: user }, { type: "image_url", image_url: { url: dataUrl } }] },
        ],
        max_tokens: 700,
        temperature: 0.2,
      },
      { prompt: `${system}\n\n${user}`, image: input.imageBase64, max_tokens: 700, temperature: 0.2 },
    ];
    for (const body of attempts) {
      try {
        const reply = replyText(await ai.run(model, body));
        const estimate = parseEstimate(reply);
        if (estimate) return { ...estimate, model };
        lastError = "The AI answered, but not in a usable format. Try again or add a description.";
      } catch (error) {
        lastError = error instanceof Error ? error.message : "AI request failed.";
      }
    }
  }
  throw new EstimateError(lastError);
}

export async function estimateMealFromText(
  ai: AiBinding,
  input: { description: string; mealType: string; date: string; items?: { name: string; portion: string }[] },
): Promise<MealEstimate & { model: string }> {
  const { system, user } = buildPrompt({ ...input, textOnly: true });
  let lastError = "The AI did not answer.";
  for (const model of TEXT_MODELS) {
    try {
      const reply = replyText(
        await ai.run(model, {
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          max_tokens: 700,
          temperature: 0.2,
        }),
      );
      const estimate = parseEstimate(reply);
      if (estimate) return { ...estimate, model };
      lastError = "The AI answered, but not in a usable format. Try adding amounts.";
    } catch (error) {
      lastError = error instanceof Error ? error.message : "AI request failed.";
    }
  }
  throw new EstimateError(lastError);
}
