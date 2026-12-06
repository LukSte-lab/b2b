import { NextResponse } from "next/server";
import { z } from "zod";
import { authorize } from "@/lib/auth";
import { EstimateError, estimateMeal, estimateMealFromText, type AiBinding } from "@/lib/ai/meal-estimate";
import { MEAL_TYPES } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  image: z.string().min(100).max(1_400_000).optional(),
  mime: z.enum(["image/jpeg", "image/png", "image/webp"]).default("image/jpeg"),
  description: z.string().max(1500).default(""),
  mealType: z.enum(MEAL_TYPES).default("lunch"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  items: z
    .array(z.object({ name: z.string().trim().min(1).max(120), portion: z.string().trim().max(120).optional().default("") }))
    .max(20)
    .optional(),
});

async function aiBinding(): Promise<AiBinding | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    return (env as { AI?: AiBinding }).AI ?? null;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  if (!authorize(req).ok) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Send a photo (JPEG, under 1 MB) or a description, and a date." }, { status: 400 });
  const ai = await aiBinding();
  const body = parsed.data;
  if (!body.image && body.description.trim().length < 3) {
    return NextResponse.json({ error: "Add a photo or type what you ate." }, { status: 400 });
  }
  if (!ai) return NextResponse.json({ error: "Estimates run on Cloudflare only." }, { status: 503 });
  if (!body.image) {
    try {
      return NextResponse.json(await estimateMealFromText(ai, { description: body.description, mealType: body.mealType, date: body.date, items: body.items }));
    } catch (error) {
      if (error instanceof EstimateError) return NextResponse.json({ error: error.message }, { status: error.status });
      return NextResponse.json({ error: "Estimate failed." }, { status: 500 });
    }
  }
  const image = body.image;
  try {
    const result = await estimateMeal(ai, {
      imageBase64: image.replace(/^data:[^,]+,/, ""),
      mime: body.mime,
      description: body.description,
      mealType: body.mealType,
      date: body.date,
      items: body.items,
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof EstimateError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Estimate failed." }, { status: 500 });
  }
}
