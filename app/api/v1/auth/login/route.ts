import { NextResponse } from "next/server";
import { allowLoginAttempt, checkPasscode, sessionCookie, signSession } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if (!allowLoginAttempt(ip)) {
    return NextResponse.json({ error: "Too many attempts. Wait ten minutes." }, { status: 429 });
  }
  let passcode = "";
  try {
    const body = (await req.json()) as { passcode?: string };
    passcode = body.passcode ?? "";
  } catch {
    return NextResponse.json({ error: "Send a passcode." }, { status: 400 });
  }
  if (!checkPasscode(passcode)) {
    return NextResponse.json({ error: "That passcode is not right." }, { status: 401 });
  }
  const session = signSession();
  const response = NextResponse.json({ ok: true, token: session.token, expiresAt: session.expiresAt });
  response.headers.set("set-cookie", sessionCookie(session.token));
  return response;
}
