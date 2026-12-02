import { openPausableEventSource } from "@/features/chat/api/pausable-event-source";

/**
 * Wire events for the per-user SSE stream (`GET /users/events`, proxied
 * through `app/api/users/events/route.ts`). Unlike
 * `@/features/chat/api/conversation-events`, this connection carries no
 * conversation id -- it is the authenticated user's own account-wide event
 * stream, opened once by `useConversationList` for as long as the sidebar
 * is mounted, not gated on any conversation being selected.
 */

/**
 * Emitted on the `conversation_created` SSE event, once per brand-new
 * conversation, from `ChatService.start_turn`. Delivered to every device
 * with this user's sidebar mounted, regardless of which (if any)
 * conversation is on screen there.
 */
export interface ConversationCreatedEvent {
  type: "conversation_created";
  conversation_id: string;
  title: string;
  created_at: string;
  cursor: string;
}

/**
 * Emitted on the `conversation_updated` SSE event once
 * `categorize_conversation_task` resolves a title + icon for a
 * conversation.
 */
export interface ConversationUpdatedEvent {
  type: "conversation_updated";
  conversation_id: string;
  title: string;
  icon: string;
  cursor: string;
}

/**
 * Emitted on the `conversation_touched` SSE event whenever a conversation's
 * `updated_at` is bumped (user message persisted, assistant turn persisted).
 * `updated_at` is the real database value (ISO 8601).
 */
export interface ConversationTouchedEvent {
  type: "conversation_touched";
  conversation_id: string;
  updated_at: string;
  cursor: string;
}

export type UserEvent =
  | ConversationCreatedEvent
  | ConversationUpdatedEvent
  | ConversationTouchedEvent;

export interface UserEventsConnection {
  close: () => void;
}

/**
 * Opens the per-user SSE connection. `EventSource` reconnects natively on a
 * drop and the backend resumes from the last delivered id via the
 * `Last-Event-ID` header it sends automatically -- same native-resume
 * pattern as `connectConversationEvents`. Closed while the tab is hidden and
 * resumed on return (see `openPausableEventSource`).
 *
 * Hits our own Next.js proxy route, never the FastAPI backend directly:
 * `EventSource` cannot set an `Authorization` header, so the proxy route
 * holds the session cookie server-side instead.
 */
export function connectUserEvents(onEvent: (event: UserEvent) => void): UserEventsConnection {
  const handleFrame = (message: MessageEvent<string>) => {
    try {
      onEvent(JSON.parse(message.data) as UserEvent);
    } catch {
      // Ignore a frame that is not the JSON vocabulary above.
    }
  };

  return openPausableEventSource("/api/users/events", {
    conversation_created: handleFrame,
    conversation_updated: handleFrame,
    conversation_touched: handleFrame,
  });
}
