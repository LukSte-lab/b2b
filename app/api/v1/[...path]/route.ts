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

/** Write-back to the Google Sheet after a sync, when the Apps Script web app is configured. Never fails the sync. */
async function pushSheetQuietly(db: Awaited<ReturnType<typeof boot>>) {
  try {
    const { pushToSheet, sheetConfigured } = await import("@/lib/sheet-writeback");
    if (sheetConfigured()) await pushToSheet(db);
  } catch {
    /* stored in integration_status */
  }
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
      const status = await readSyncStatus(db);
      if (status.caughtUp && !status.lastError) await pushSheetQuietly(db);
      return NextResponse.json(await readSyncStatus(db));
    }
    return NextResponse.json(await readSyncStatus(db));
  }
  if (parts[0] === "lyfta-sync" && (req.method === "GET" || req.method === "POST")) {
    const { readLyftaStatus, syncLyfta } = await import("@/lib/lyfta/sync");
    const db = await boot();
    if (req.method === "POST") {
      const status = await syncLyfta(db);
      if (status.configured && !status.lastError) await pushSheetQuietly(db);
      return NextResponse.json(status);
    }
    return NextResponse.json(await readLyftaStatus(db));
  }
  if (parts[0] === "checks" && req.method === "GET") {
    const { listChecks } = await import("@/lib/checks-store");
    return NextResponse.json({ checks: await listChecks(await boot()) });
  }
  if (parts[0] === "checks" && parts[1] === "resolve" && req.method === "POST") {
    const { resolveSuggestion, listChecks } = await import("@/lib/checks-store");
    const db = await boot();
    const body = (await readPayload(req)) as { date?: string; source?: string; action?: string };
    if (!body?.date || !body.source || (body.action !== "accept" && body.action !== "dismiss")) {
      return NextResponse.json({ error: "Send date, source and action (accept or dismiss)." }, { status: 400 });
    }
    try {
      await resolveSuggestion(db, body.date, body.source, body.action);
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : "Could not update." }, { status: 400 });
    }
    return NextResponse.json({ checks: await listChecks(db) });
  }
  if (parts[0] === "sheet-sync" && (req.method === "GET" || req.method === "POST")) {
    const { readSheetStatus, pushToSheet } = await import("@/lib/sheet-writeback");
    const db = await boot();
    return NextResponse.json(req.method === "POST" ? await pushToSheet(db) : await readSheetStatus(db));
  }
  const payload = req.method === "GET" || req.method === "DELETE" ? null : await readPayload(req);
  const db = await boot();
  const result = await dispatch(db, req.method, parts, payload, new URL(req.url));
  if (parts[0] === "food" && req.method !== "GET" && result.status < 300) await pushSheetQuietly(db);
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
