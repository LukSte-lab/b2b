import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PUBLIC_PREFIXES = ["/login", "/api/v1/auth/login", "/api/v1/health", "/icons/", "/sw.js"];

function isPublic(pathname: string) {
  if (pathname === "/manifest.webmanifest" || pathname === "/favicon.ico") return true;
  return PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix));
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (isPublic(pathname)) return NextResponse.next();
  const hasSession = Boolean(req.cookies.get("b2b_session")?.value);
  const header = req.headers.get("authorization") || "";
  const hasKey = header.toLowerCase().startsWith("bearer ") || Boolean(req.headers.get("x-api-key"));
  if (pathname.startsWith("/api/")) {
    if (hasSession || hasKey) return NextResponse.next();
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (hasSession) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
