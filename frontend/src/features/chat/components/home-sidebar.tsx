import { useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowLeftRight,
  BarChart3,
  HeartPulse,
  History,
  Loader2,
  LogOut,
  MessageCircle,
  Pencil,
  Plus,
  Route,
  ShieldCheck,
  UserRound,
  Users,
  Volleyball,
  X,
} from "lucide-react";

import { AssistantMark } from "@/components/shared/assistant-mark";
import { initialsFromName } from "@/features/auth/initials";
import { groupConversations } from "@/features/chat/group-conversations";
import type { ConversationSummary } from "@/features/chat/types";
import { cn } from "@/lib/utils";

/**
 * The backend's `icon` is a semantic category key
 * (`CategoryIcon`/`CATEGORY_ICONS` in `backend/src/infra/task_queue/chat_streams.py`),
 * not a literal icon component name -- mapped here to a concrete glyph.
 * `null` (not yet categorized) or an unrecognized value both fall back to
 * `MessageCircle`, the same glyph every conversation used before categorization
 * existed. Each branch renders its icon tag directly (rather than resolving
 * a component reference into a variable first) so `eslint-plugin-react-hooks`'s
 * `static-components` rule -- which flags a JSX tag whose component identity
 * is computed during render -- has nothing to flag; every tag here is a
 * literal, stable top-level import.
 */
function CategoryGlyph({ icon, className }: { icon: string | null; className: string }) {
  switch (icon) {
    case "player":
      return <UserRound className={className} strokeWidth={1.5} aria-hidden="true" />;
    case "team":
      return <Users className={className} strokeWidth={1.5} aria-hidden="true" />;
    case "match":
      return <Volleyball className={className} strokeWidth={1.5} aria-hidden="true" />;
    case "tactics":
      return <Route className={className} strokeWidth={1.5} aria-hidden="true" />;
    case "transfer":
      return <ArrowLeftRight className={className} strokeWidth={1.5} aria-hidden="true" />;
    case "injury":
      return <HeartPulse className={className} strokeWidth={1.5} aria-hidden="true" />;
    case "stats":
      return <BarChart3 className={className} strokeWidth={1.5} aria-hidden="true" />;
    case "history":
      return <History className={className} strokeWidth={1.5} aria-hidden="true" />;
    case "general":
    default:
      return <MessageCircle className={className} strokeWidth={1.5} aria-hidden="true" />;
  }
}

const ICON_BUTTON_CLASS =
  "focus-ring pressable flex size-10 shrink-0 items-center justify-center text-ink-secondary hover:bg-surface-800 hover:text-ink-primary";

const subscribeToNothing = () => () => {};

/** "⌘" on Apple platforms, "Ctrl" elsewhere. The server and the first client
 * render say "Ctrl"; Apple devices correct it right after hydration.
 */
function useShortcutModifier(): string {
  const isApple = useSyncExternalStore(
    subscribeToNothing,
    () => /Mac|iPhone|iPad/.test(navigator.platform),
    () => false,
  );
  return isApple ? "⌘" : "Ctrl";
}

function ConversationRow({
  conversation,
  isActive,
  onRename,
  onNavigate,
}: {
  conversation: ConversationSummary;
  isActive: boolean;
  onRename: (conversation: ConversationSummary) => void;
  onNavigate: () => void;
}) {
  const title = conversation.title || "New chat";
  const glyphClass = cn("size-4 shrink-0", isActive ? "text-ink-primary" : "text-ink-muted");

  return (
    // The open conversation is marked by a rule on its leading edge as well
    // as by its fill, so the state does not rest on a shade of black alone.
    <div
      className={cn(
        "group flex h-11 items-center gap-0.5 border-l-2 pr-ds-1 transition-colors duration-150 ease-out md:h-10",
        isActive ? "border-ink-primary bg-surface-800" : "border-transparent hover:bg-surface-900",
      )}
    >
      <Link
        href={`/home/${conversation.id}`}
        onClick={onNavigate}
        title={title}
        aria-current={isActive ? "page" : undefined}
        className={cn(
          "focus-ring flex h-full min-w-0 flex-1 items-center gap-ds-3 px-ds-3 text-body-md transition-colors duration-150 ease-out",
          isActive ? "font-medium text-ink-primary" : "text-ink-secondary group-hover:text-ink-primary",
        )}
      >
        {conversation.isGenerating ? (
          <Loader2 className={cn(glyphClass, "motion-safe:animate-spin")} aria-hidden="true" />
        ) : (
          <CategoryGlyph icon={conversation.icon} className={glyphClass} />
        )}
        <span className="flex-1 truncate">{title}</span>
        {conversation.isGenerating ? <span className="sr-only">Generating a reply</span> : null}
      </Link>
      {/* Revealed on hover or keyboard focus; always shown where there is no hover. */}
      <button
        type="button"
        aria-label={`Rename ${conversation.title || "chat"}`}
        onClick={() => onRename(conversation)}
        className="focus-ring pressable flex size-8 shrink-0 items-center justify-center text-ink-muted opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-surface-600 hover:text-ink-primary [@media(hover:none)]:opacity-100"
      >
        <Pencil className="size-3.5" aria-hidden />
      </button>
    </div>
  );
}

function ConversationGroup({
  label,
  conversations,
  activeId,
  onRename,
  onNavigate,
}: {
  label: string;
  conversations: ConversationSummary[];
  activeId: string | null;
  onRename: (conversation: ConversationSummary) => void;
  onNavigate: () => void;
}) {
  if (conversations.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-0.5">
      <span className="px-ds-3 pb-ds-1 text-label-sm text-ink-muted">{label}</span>
      {conversations.map((conversation) => (
        <ConversationRow
          key={conversation.id}
          conversation={conversation}
          isActive={conversation.id === activeId}
          onRename={onRename}
          onNavigate={onNavigate}
        />
      ))}
    </div>
  );
}

/** Row-shaped placeholders while the first page of conversations loads. */
function ConversationListSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-ds-1">
      <span className="sr-only">Loading conversations…</span>
      {["w-3/4", "w-1/2", "w-2/3"].map((width) => (
        <div key={width} className="flex h-10 items-center gap-ds-3 px-ds-3" aria-hidden="true">
          <div className="size-4 shrink-0 bg-surface-700 motion-safe:animate-pulse" />
          <div className={cn("h-3 bg-surface-700 motion-safe:animate-pulse", width)} />
        </div>
      ))}
    </div>
  );
}

/**
 * The conversations sidebar (AppSidebar.dc.html): branding, new chat, grouped
 * history and the profile row. A fixed column on desktop; on mobile the same
 * element is a drawer that slides in from the left over a scrim, opened from
 * the top bar.
 */
export function HomeSidebar({
  conversations,
  activeId,
  isLoading,
  loadError,
  userName,
  isAdmin,
  isGuest,
  isMobileOpen,
  onMobileClose,
  onNewChat,
  onRename,
  onLogout,
}: {
  conversations: ConversationSummary[];
  activeId: string | null;
  isLoading: boolean;
  loadError: string | null;
  userName: string;
  isAdmin: boolean;
  /** A guest session has nothing to log out of: doing so would only drop
   * its conversations. It gets a way to sign in instead.
   */
  isGuest: boolean;
  isMobileOpen: boolean;
  onMobileClose: () => void;
  onNewChat: () => void;
  onRename: (conversation: ConversationSummary) => void;
  onLogout: () => void;
}) {
  const grouped = groupConversations(conversations);
  const isEmpty = !isLoading && conversations.length === 0 && loadError === null;
  const initials = initialsFromName(userName);
  const shortcutModifier = useShortcutModifier();

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onMobileClose}
        className={cn(
          "fixed inset-0 z-40 bg-overlay-scrim transition-opacity duration-300 ease-ui md:hidden",
          isMobileOpen ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />
      <aside
        aria-label="Conversations"
        className={cn(
          // `invisible` (not just off-screen) keeps the closed drawer out of
          // the tab order and away from screen readers.
          "fixed inset-y-0 left-0 z-50 flex w-[min(86vw,320px)] shrink-0 flex-col border-r border-border-subtle bg-surface-950 transition-[translate,visibility] duration-300 ease-ui motion-reduce:transition-none",
          isMobileOpen ? "translate-x-0" : "invisible -translate-x-full",
          "md:visible md:static md:z-auto md:w-[264px] md:translate-x-0 md:transition-none",
        )}
      >
        <div className="flex min-h-0 grow flex-col gap-ds-5 p-ds-4 pt-ds-3">
          <div className="flex h-8 items-center gap-ds-3">
            <AssistantMark size={32} />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-heading-sm">World Cup AI Scout</span>
              <span className="text-label-sm text-ink-muted">2026 edition</span>
            </div>
            <button
              type="button"
              aria-label="Close conversations"
              onClick={onMobileClose}
              className={cn(ICON_BUTTON_CLASS, "md:hidden")}
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <button
            type="button"
            onClick={onNewChat}
            className="focus-ring pressable flex h-11 shrink-0 items-center gap-ds-3 border border-border-strong px-ds-3 text-label-sm text-ink-primary hover:bg-surface-800"
          >
            <Plus className="size-4" strokeWidth={2} aria-hidden="true" />
            <span className="flex-1 text-left">New chat</span>
            <kbd className="hidden font-mono text-[11px] leading-4 font-medium text-ink-muted md:inline">
              {shortcutModifier} K
            </kbd>
          </button>
          <nav
            aria-label="Previous chats"
            className="flex min-h-0 flex-1 flex-col gap-ds-4 overflow-y-auto overscroll-contain"
          >
            {isLoading && <ConversationListSkeleton />}
            {loadError && <p className="px-ds-3 text-body-sm text-ink-muted">{loadError}</p>}
            {isEmpty && (
              <p className="px-ds-3 text-body-sm text-ink-muted">
                Your chats will show up here.
              </p>
            )}
            <ConversationGroup
              label="Today"
              conversations={grouped.today}
              activeId={activeId}
              onRename={onRename}
              onNavigate={onMobileClose}
            />
            <ConversationGroup
              label="Earlier"
              conversations={grouped.earlier}
              activeId={activeId}
              onRename={onRename}
              onNavigate={onMobileClose}
            />
          </nav>
          <div className="-mx-ds-4 -mb-ds-4 flex h-14 shrink-0 items-center gap-ds-3 border-t border-border-subtle px-ds-4">
            <div className="flex size-8 shrink-0 items-center justify-center border border-border-strong font-display text-[15px] leading-none font-bold text-ink-primary uppercase">
              {initials}
            </div>
            <span className="min-w-0 flex-1 truncate text-body-md text-ink-secondary">
              {userName}
            </span>
            {isAdmin ? (
              <Link
                href="/identity-links"
                aria-label="Admin"
                title="Admin"
                className={ICON_BUTTON_CLASS}
              >
                <ShieldCheck className="size-[18px]" aria-hidden="true" />
              </Link>
            ) : null}
            {isGuest ? (
              <Link
                href="/login"
                className="focus-ring pressable flex h-10 shrink-0 items-center px-ds-3 text-label-sm text-ink-secondary hover:bg-surface-800 hover:text-ink-primary"
              >
                Sign in
              </Link>
            ) : (
              <button
                type="button"
                aria-label="Log out"
                title="Log out"
                onClick={onLogout}
                className={ICON_BUTTON_CLASS}
              >
                <LogOut className="size-[18px]" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
