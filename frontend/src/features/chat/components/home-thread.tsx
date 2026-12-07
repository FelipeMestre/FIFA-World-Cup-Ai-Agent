"use client";

import type { ReactNode } from "react";

import { MessageList } from "@/features/chat/components/message-list";
import { MessageListSkeleton } from "@/features/chat/components/message-list-skeleton";
import type { ChatMessage, EntityRef } from "@/features/chat/types";

/**
 * The active-thread state of the home page (HomeActive.dc.html): just the
 * question/answer turns. The thread's top bar lives in `ThreadHeader`
 * (rendered by home-shell.tsx above this AND the side panel) and the
 * follow-up composer is `ThreadComposer` (rendered by `HomeShell` as a
 * layout sibling below the scroll area) -- see each component's docstring
 * for why they're not part of this one.
 */
export function HomeThread({
  conversationId,
  messages,
  isLoadingHistory,
  openEntity,
  onOpenEntity,
  onRegenerate,
  children,
}: {
  conversationId: string | null;
  messages: ChatMessage[];
  /** True until a saved conversation's messages are in. The server render
   * already has it set, so the skeleton covers the wait for hydration too.
   */
  isLoadingHistory: boolean;
  openEntity: EntityRef | null;
  onOpenEntity: (ref: EntityRef, sourceMessageId: string) => void;
  onRegenerate: (question: string) => void;
  /**
   * The routed page's SSR-resolved content -- `ConversationHydrator` today,
   * which renders `null` and hands the replay to the thread state.
   */
  children?: ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[760px] grow flex-col self-center px-4 py-10 md:px-6">
      {children}
      {isLoadingHistory && messages.length === 0 ? <MessageListSkeleton /> : null}
      <MessageList
        conversationId={conversationId}
        messages={messages}
        openEntity={openEntity}
        onOpenEntity={onOpenEntity}
        onRegenerate={onRegenerate}
      />
    </div>
  );
}
