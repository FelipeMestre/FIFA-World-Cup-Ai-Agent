"use client";

import Link from "next/link";
import { Menu, ShieldCheck, SquarePen } from "lucide-react";

import { AssistantMark } from "@/components/shared/assistant-mark";

const ICON_BUTTON_CLASS =
  "focus-ring pressable flex size-11 shrink-0 items-center justify-center rounded-md text-ink-secondary hover:bg-surface-800 hover:text-ink-primary";

/**
 * The chat's top bar on mobile (MobileEmpty.dc.html / MobileChat.dc.html).
 * Desktop has none: branding lives in the sidebar there. It names the open
 * thread, or the app when there is none, and holds the two actions a phone
 * has no sidebar for: opening the conversations drawer and starting a chat.
 */
export function AppHeader({
  title,
  isAdmin = false,
  onOpenMenu,
  onNewChat,
}: {
  /** The open thread's title. Omit on the empty state to show the app name. */
  title?: string;
  isAdmin?: boolean;
  onOpenMenu: () => void;
  onNewChat: () => void;
}) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-ds-1 border-b border-border-subtle bg-surface-900 px-ds-2">
      <button
        type="button"
        aria-label="Open conversations"
        onClick={onOpenMenu}
        className={ICON_BUTTON_CLASS}
      >
        <Menu className="size-5" aria-hidden />
      </button>
      <div className="flex min-w-0 flex-1 items-center gap-ds-2 px-ds-1">
        {title ? null : <AssistantMark size={28} radius="rounded-md" />}
        <span className="truncate text-heading-sm">{title ?? "World Cup AI Scout"}</span>
      </div>
      {isAdmin ? (
        <Link href="/identity-links" aria-label="Admin" className={ICON_BUTTON_CLASS}>
          <ShieldCheck className="size-5" aria-hidden />
        </Link>
      ) : null}
      <button type="button" aria-label="New chat" onClick={onNewChat} className={ICON_BUTTON_CLASS}>
        <SquarePen className="size-5" aria-hidden />
      </button>
    </header>
  );
}
