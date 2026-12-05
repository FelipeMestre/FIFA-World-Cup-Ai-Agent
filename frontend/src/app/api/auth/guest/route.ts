import { NextResponse } from "next/server";

import { BACKEND_API_URL } from "@/lib/api/config";
import { safeNextPath } from "@/lib/auth/safe-next-path";
import { setSessionToken } from "@/lib/auth/session";

interface BackendGuestResponse {
  access_token: string;
  expires_in_minutes: number;
}

/**
 * Starts a guest session and sends the visitor on to `next`. `proxy.ts`
 * redirects here when a visitor arrives without a session, so the app opens
 * without a login form. The guest JWT goes into the same httpOnly cookie a
 * login uses. If the backend refuses (daily guest cap) or is unreachable, the
 * visitor lands on `/login` instead.
 */
export async function GET(request: Request) {
  const next = safeNextPath(new URL(request.url).searchParams.get("next"));

  let backendResponse: Response;
  try {
    backendResponse = await fetch(`${BACKEND_API_URL}/auth/guest`, { method: "POST" });
  } catch {
    return redirectTo("/login");
  }
  if (!backendResponse.ok) {
    return redirectTo("/login");
  }

  const payload = (await backendResponse.json()) as BackendGuestResponse;
  await setSessionToken(payload.access_token, payload.expires_in_minutes);
  return redirectTo(next);
}

// Relative `Location`: `request.url` carries the server's own host, which
// behind a proxy or inside a container is not the host the visitor used.
function redirectTo(path: string): NextResponse {
  return new NextResponse(null, { status: 307, headers: { Location: path } });
}
