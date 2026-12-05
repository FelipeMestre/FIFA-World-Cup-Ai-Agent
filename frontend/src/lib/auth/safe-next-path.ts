const SIGNED_IN_LANDING = "/home";

/**
 * The in-app path to return to after starting a session. Anything that could
 * leave the site (`https://…`, `//host`, `/\host`) falls back to the landing
 * page, so the redirect can never be turned into an open redirect.
 */
export function safeNextPath(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return SIGNED_IN_LANDING;
  }
  return next;
}
