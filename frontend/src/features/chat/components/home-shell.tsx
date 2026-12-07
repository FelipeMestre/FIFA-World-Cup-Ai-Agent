"use client";

import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { useParams, useRouter } from "next/navigation";

import { AppHeader } from "@/components/layout/app-header";
import { logout } from "@/features/auth/api/logout";
import { ChatComposer, type ChatComposerHandle } from "@/features/chat/components/chat-composer";
import type { EntityOption } from "@/features/chat/components/entity-chip-selector";
import {
  DatasetStrip,
  HomeHero,
  SuggestedPrompts,
} from "@/features/chat/components/home-empty-state";
import { HomeSidebar } from "@/features/chat/components/home-sidebar";
import { HomeThread } from "@/features/chat/components/home-thread";
import { RenameConversationDialog } from "@/features/chat/components/rename-conversation-dialog";
import { SidePanel } from "@/features/chat/components/side-panel";
import { ThreadHeader } from "@/features/chat/components/thread-header";
import { isConversationId } from "@/features/chat/conversation-id";
import { ThreadHydrationProvider } from "@/features/chat/thread-hydration-context";
import { useChatPanel } from "@/features/chat/hooks/use-chat-panel";
import { useChatThread } from "@/features/chat/hooks/use-chat-thread";
import { useConversationList } from "@/features/chat/hooks/use-conversation-list";
import type { ConversationSummary } from "@/features/chat/types";
import { cn } from "@/lib/utils";

function conversationIdFromParams(raw: string | string[] | undefined): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === "string" && isConversationId(value) ? value : null;
}

/**
 * The chat page: sidebar, thread (or the empty state) and the detail panel.
 * The layout is responsive in CSS only, with no viewport branch in JS, so the
 * phone layout is already right on the first paint.
 *
 * Desktop: sidebar · centered hero, composer and suggested questions.
 * Mobile: top bar, sidebar as a drawer, composer docked to the bottom.
 */
export function HomeShell({
  children,
  userName,
  isAdmin,
  isGuest,
}: {
  children?: ReactNode;
  userName: string;
  isAdmin: boolean;
  isGuest: boolean;
}) {
  const router = useRouter();
  const params = useParams();
  const urlConversationId = conversationIdFromParams(
    params.conversationId as string | string[] | undefined,
  );
  const [selectedMatch, setSelectedMatch] = useState<EntityOption[]>([]);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const composerRef = useRef<ChatComposerHandle>(null);
  const {
    messages,
    conversationId,
    isSending,
    isLoadingHistory,
    submit,
    reset,
    resolveEntity,
    hydrate,
  } = useChatThread({
    urlConversationId,
    onConversationCreated: (id) => {
      // Native history so Next does not remount the home layout on first send.
      window.history.replaceState(window.history.state, "", `/home/${id}`);
    },
  });
  const panel = useChatPanel();
  const conversationList = useConversationList();
  const refreshConversations = conversationList.refresh;
  const wasSending = useRef(false);
  const [renameTarget, setRenameTarget] = useState<ConversationSummary | null>(null);

  useEffect(() => {
    if (wasSending.current !== isSending) {
      void refreshConversations();
    }
    wasSending.current = isSending;
  }, [isSending, refreshConversations]);

  const hasThread = messages.length > 0 || Boolean(conversationId) || isLoadingHistory;
  const activeConversation = conversationList.conversations.find(
    (row) => row.id === conversationId,
  );
  const firstQuestion = messages.find((message) => message.role === "user");
  const firstQuestionTitle =
    firstQuestion?.parts[0]?.type === "text" ? firstQuestion.parts[0].content : null;
  const threadTitle = activeConversation?.title || firstQuestionTitle || "New chat";

  /** The question behind the widget shown in the panel: the user message
   * right before the answer the widget belongs to.
   */
  const panelSourcePreview = (() => {
    const answerIndex = messages.findIndex(
      (message) => message.id === panel.state.sourceMessageId,
    );
    const question = answerIndex > 0 ? messages[answerIndex - 1] : undefined;
    const part = question?.role === "user" ? question.parts[0] : undefined;
    return part?.type === "text" ? part.content : "";
  })();

  /** The selected Match chip, forwarded on every send so a follow-up keeps
   * the selection. The chip stays visible in the composer for as long as it
   * applies, which is where the user clears it.
   */
  const matchSubmitContext = () => {
    const match = selectedMatch[0];
    return match ? { matchId: Number(match.id), label: match.name } : undefined;
  };

  /** Sends a question. A selected match is enough on its own (no text
   * required): the match directive alone gives the agent something to analyze.
   */
  const startChat = (message: string) => {
    const trimmed = message.trim();
    const context = matchSubmitContext();
    if ((!trimmed && !context) || isSending) return;
    submit(trimmed || `Tell me about ${context?.label}.`, context);
  };

  const startNewChat = () => {
    panel.close();
    reset();
    setIsSidebarOpen(false);
    window.history.replaceState(window.history.state, "", "/home");
    if (urlConversationId) {
      router.push("/home");
    }
    composerRef.current?.focus();
  };

  const handleLogout = async () => {
    await logout();
    router.push("/login");
    router.refresh();
  };

  const openRenameForActiveThread = () => {
    if (!conversationId) return;
    const now = new Date().toISOString();
    setRenameTarget({
      id: conversationId,
      title: threadTitle,
      icon: activeConversation?.icon ?? null,
      updatedAt: now,
      createdAt: now,
      isGenerating: false,
    });
  };

  const handleShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Escape") {
      setIsSidebarOpen(false);
      return;
    }
    if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      startNewChat();
    }
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleShortcut(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  return (
    <ThreadHydrationProvider value={hydrate}>
      <div className="flex h-dvh flex-col bg-surface-950">
        {/* Desktop has no global top bar: branding lives in the sidebar and
            the thread brings its own header. */}
        <div className="shrink-0 md:hidden">
          <AppHeader
            title={hasThread ? threadTitle : undefined}
            isAdmin={isAdmin}
            onOpenMenu={() => setIsSidebarOpen(true)}
            onNewChat={startNewChat}
          />
        </div>
        <div className="flex min-h-0 grow">
          <HomeSidebar
            conversations={conversationList.conversations}
            activeId={conversationId}
            isLoading={conversationList.isLoading}
            loadError={conversationList.loadError}
            userName={userName}
            isAdmin={isAdmin}
            isGuest={isGuest}
            isMobileOpen={isSidebarOpen}
            onMobileClose={() => setIsSidebarOpen(false)}
            onNewChat={startNewChat}
            onRename={setRenameTarget}
            onLogout={handleLogout}
          />

          {/* ThreadHeader spans this column (main + side panel) so the panel
              starts right where it ends, with no header of its own. */}
          <div className="flex min-h-0 min-w-0 grow flex-col">
            {hasThread ? (
              <ThreadHeader
                title={threadTitle}
                canRename={Boolean(conversationId)}
                onRename={openRenameForActiveThread}
              />
            ) : (
              <DatasetStrip />
            )}
            <div className="flex min-h-0 grow">
              <main
                className={cn(
                  "relative flex min-h-0 min-w-0 grow flex-col",
                  !hasThread && "md:justify-center-safe md:overflow-y-auto",
                )}
              >
                {hasThread ? (
                  // Scrolls inside the shell rather than scrolling the page, so
                  // the header, sidebar and composer stay put.
                  <div
                    data-chat-scroll-container
                    className="flex min-h-0 min-w-0 flex-1 flex-col items-center overflow-x-hidden overflow-y-auto overscroll-contain"
                  >
                    <HomeThread
                      conversationId={conversationId}
                      messages={messages}
                      isLoadingHistory={isLoadingHistory}
                      openEntity={panel.state.openEntity}
                      onOpenEntity={panel.openEntity}
                      onRegenerate={submit}
                    >
                      {children}
                    </HomeThread>
                  </div>
                ) : (
                  <HomeHero onSelectPrompt={startChat} />
                )}

                {/* Same instance in both states (it keeps its slot among the
                    siblings), so the draft and the match chip survive the
                    first send. */}
                <ChatComposer
                  ref={composerRef}
                  placement={hasThread ? "docked" : "centered"}
                  isAnswering={isSending}
                  selectedMatch={selectedMatch}
                  onSelectedMatchChange={setSelectedMatch}
                  onSubmit={startChat}
                />

                {hasThread ? null : (
                  <SuggestedPrompts
                    className="hidden px-ds-12 pt-ds-6 pb-ds-6 md:flex"
                    onSelect={startChat}
                  />
                )}
              </main>

              <SidePanel
                panelState={panel.state}
                resolveEntity={resolveEntity}
                fromMessagePreview={panelSourcePreview}
                onCollapse={panel.collapse}
                onExpand={panel.expand}
                onClose={panel.close}
                onJumpToMessage={panel.jumpToMessage}
              />
            </div>
          </div>
        </div>
        <RenameConversationDialog
          conversationId={renameTarget?.id ?? null}
          currentTitle={renameTarget?.title ?? ""}
          open={renameTarget !== null}
          onOpenChange={(open) => {
            if (!open) setRenameTarget(null);
          }}
          onSave={conversationList.rename}
        />
      </div>
    </ThreadHydrationProvider>
  );
}
