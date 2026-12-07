import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { proxy } from "@/proxy";

/** A token shaped like the backend's JWT. The proxy never checks the signature. */
function sessionToken(claims: Record<string, unknown>): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${encode({ alg: "HS256", typ: "JWT" })}.${encode(claims)}.signature`;
}

function visit(path: string, token?: string): Response {
  const init = token ? { headers: { cookie: `fai_session=${token}` } } : undefined;
  return proxy(new NextRequest(`http://localhost${path}`, init));
}

/** Path and query the response redirects to, or null when the request goes through. */
function redirectTarget(response: Response): string | null {
  const location = response.headers.get("location");
  if (!location) return null;
  const url = new URL(location);
  return url.pathname + url.search;
}

const guestToken = sessionToken({ sub: "7", is_admin: false, is_guest: true });
const memberToken = sessionToken({ sub: "8", is_admin: false, is_guest: false });

describe("proxy", () => {
  it("lets a guest open the sign-in page, keeping their session", () => {
    expect(redirectTarget(visit("/login", guestToken))).toBeNull();
  });

  it("sends a registered user away from the sign-in page", () => {
    expect(redirectTarget(visit("/login", memberToken))).toBe("/home");
  });

  it("treats a session it cannot read as registered, as it did before guests could sign in", () => {
    expect(redirectTarget(visit("/login", "not-a-jwt"))).toBe("/home");
  });

  it("leaves the sign-in page reachable without a session", () => {
    expect(redirectTarget(visit("/login"))).toBeNull();
  });

  it("gives a visitor without a session a guest session and brings them back", () => {
    expect(redirectTarget(visit("/home"))).toBe("/api/auth/guest?next=%2Fhome");
  });

  it("lets any session into the app", () => {
    expect(redirectTarget(visit("/home", guestToken))).toBeNull();
    expect(redirectTarget(visit("/home", memberToken))).toBeNull();
  });
});
