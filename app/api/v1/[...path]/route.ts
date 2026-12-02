import { NextResponse } from "next/server";
import { authorize } from "@/lib/auth";
import { boot } from "@/lib/boot";
import { dispatch, type DispatchResult } from "@/lib/server/dispatch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function readPayload(req: Request): Promise<unknown> {
  const type = req.headers.get("content-type") || "";
  if (type.includes("multipart/form-data")) {
    const form = await req.formData();
    const body: Record<string, unknown> = {};
    for (const [key, value] of form.entries()) {
      if (typeof value !== "string") {
        const bytes = Buffer.from(await value.arrayBuffer());
        body.photoBase64 = bytes.toString("base64");
        body.photoMime = value.type || "image/jpeg";
        continue;
      }
      body[key] = value;
    }
    return body;
  }
  const text = await req.text();
  if (!text) return {};
  return JSON.parse(text);
}

function respond(result: DispatchResult) {
  if (result.kind === "json") return NextResponse.json(result.body, { status: result.status });
  const headers = new Headers({ "content-type": result.contentType });
  if (result.filename) headers.set("content-disposition", `attachment; filename="${result.filename}"`);
  const body = typeof result.body === "string" ? result.body : new Uint8Array(result.body);
  return new NextResponse(body, { status: result.status, headers });
}

async function handle(req: Request, parts: string[]) {
  if (!authorize(req).ok) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (parts[0] === "sync" && (req.method === "GET" || req.method === "POST")) {
    const { readSyncStatus } = await import("@/lib/garmin/sync");
    const { executeGarminSync } = await import("@/lib/garmin/job");
    const db = await boot();
    if (req.method === "POST") {
      try {
        await executeGarminSync();
      } catch {
        /* The status row stores the message for More. */
      }
    }
    return NextResponse.json(await readSyncStatus(db));
  }
  const payload = req.method === "GET" || req.method === "DELETE" ? null : await readPayload(req);
  const result = await dispatch(await boot(), req.method, parts, payload, new URL(req.url));
  return respond(result);
}

type Ctx = { params: Promise<{ path: string[] }> };

export async function GET(req: Request, ctx: Ctx) {
  return handle(req, (await ctx.params).path);
}
export async function POST(req: Request, ctx: Ctx) {
  return handle(req, (await ctx.params).path);
}
export async function PATCH(req: Request, ctx: Ctx) {
  return handle(req, (await ctx.params).path);
}
export async function PUT(req: Request, ctx: Ctx) {
  return handle(req, (await ctx.params).path);
}
export async function DELETE(req: Request, ctx: Ctx) {
  return handle(req, (await ctx.params).path);
}
