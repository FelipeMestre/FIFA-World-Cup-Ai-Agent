import Link from "next/link";

import { AssistantMark } from "@/components/shared/assistant-mark";
import { LoginForm } from "@/features/auth";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

/**
 * Thin routing shell -- composes the auth feature's login form (Login.dc.html).
 * Visitors never land here on their own: the proxy gives them a guest session
 * instead. The page is for registered accounts, so it also offers the way back
 * into the app as a guest.
 */
export default function LoginPage() {
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center gap-ds-6 overflow-hidden bg-surface-950 p-ds-6">
      {/* Pitch markings: the one decorative layer, and the subject of the app. */}
      <svg
        className="pointer-events-none absolute inset-0 size-full"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        stroke="#F4F6F9"
        strokeOpacity="0.04"
        strokeWidth="1.5"
        aria-hidden="true"
      >
        <path d="M720 0v900" />
        <circle cx="720" cy="450" r="160" />
        <rect x="-2" y="220" width="240" height="460" />
        <rect x="1202" y="220" width="240" height="460" />
        <rect x="-2" y="340" width="90" height="220" />
        <rect x="1352" y="340" width="90" height="220" />
      </svg>

      <div className="relative flex flex-col items-center gap-ds-3 text-center">
        <AssistantMark size={56} radius="rounded-xl" />
        <h1 className="text-display-md tracking-[-0.02em]">Sign in</h1>
        <p className="max-w-[360px] text-body-md text-pretty text-ink-secondary">
          For registered World Cup AI Scout accounts. No account needed to try the app.
        </p>
      </div>

      <LoginForm />

      <Link
        href="/home"
        className="focus-ring relative rounded-sm text-label-md text-accent-live transition-colors duration-150 ease-out hover:text-accent-live-strong"
      >
        Continue as a guest
      </Link>
    </main>
  );
}
