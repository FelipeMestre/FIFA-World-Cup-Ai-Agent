import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Auth gate. Next.js 16 renamed `middleware.ts` to `proxy.ts` (same
 * behavior, see node_modules/next/dist/docs/.../proxy.md) -- this is the
 * replacement, not a new pattern.
 *
 * This only checks for the *presence* of the session cookie (and, for
 * `/login`, its unverified guest claim) for a fast redirect; the cookie's JWT
 * is still verified by the FastAPI backend on every request made through the
 * conversation Route Handlers. The checks here are a UX shortcut, not the
 * authorization boundary.
 */
const SESSION_COOKIE_NAME = "fai_session";
const PUBLIC_PATHS = new Set(["/login"]);
const SIGNED_IN_LANDING = "/home";

/**
 * Reads the `is_guest` claim from the session JWT without verifying it. That
 * is enough here: the answer only decides whether `/login`, a public page, is
 * shown or skipped. A cookie that cannot be read counts as registered.
 */
function isGuestSession(token: string): boolean {
  try {
    const payload = token.split(".")[1] ?? "";
    const claims = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    return claims.is_guest === true;
  } catch {
    return false;
  }
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const sessionToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const hasSession = sessionToken !== undefined;

  // No login wall: a visitor without a session gets a guest session and
  // comes straight back. `/login` stays reachable for registered users.
  if (!hasSession && !PUBLIC_PATHS.has(pathname)) {
    const guestUrl = new URL("/api/auth/guest", request.url);
    guestUrl.searchParams.set("next", pathname === "/" ? SIGNED_IN_LANDING : pathname);
    return NextResponse.redirect(guestUrl);
  }

  // `/` has no page of its own, and a registered visitor has no use for the
  // login form. A guest does: it is how they sign in, and they keep their
  // session (and conversations) if they come back without doing so.
  const skipsLogin = pathname === "/login" && hasSession && !isGuestSession(sessionToken);
  if (skipsLogin || (hasSession && pathname === "/")) {
    return NextResponse.redirect(new URL(SIGNED_IN_LANDING, request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/home", "/home/:path*", "/login"],
};
