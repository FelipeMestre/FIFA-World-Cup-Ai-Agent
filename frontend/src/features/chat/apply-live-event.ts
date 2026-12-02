import type { ChatStreamEvent, UserMessageEvent } from "@/features/chat/api/conversation-events";
import { parseMessageParts } from "@/features/chat/parse-message-parts";
import { messagePartSchema } from "@/features/chat/schemas/message-part.schema";
import type { ChatMessage, MessagePart } from "@/features/chat/types";

function makeId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `msg_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

function textOf(message: ChatMessage): string | undefined {
  for (const part of message.parts) {
    if (part.type === "text") return part.content;
  }
  return undefined;
}

function streamingAssistant(): ChatMessage {
  return { id: makeId(), role: "assistant", parts: [], reasoning: "", isStreaming: true };
}

/** Raw wire shape of the `user_message` event's `metadata` field -- snake_case,
 * per the backend's `{"match_selector": {"match_id": ..., "label": ...}}`.
 */
interface RawMatchSelectorMetadata {
  match_selector?: { match_id: number; label: string };
}

function parseMetadata(raw: unknown): ChatMessage["metadata"] {
  if (!raw || typeof raw !== "object") return null;
  const matchSelector = (raw as RawMatchSelectorMetadata).match_selector;
  if (!matchSelector) return null;
  return { matchSelector: { matchId: matchSelector.match_id, label: matchSelector.label } };
}

function userMessage(content: string, serverId: number, metadata?: unknown): ChatMessage {
  return {
    id: makeId(),
    serverId,
    role: "user",
    parts: [{ type: "text", content }],
    metadata: parseMetadata(metadata),
  };
}

/** Stamps the persisted id onto an already-shown user message, if it lacks one. */
export function withServerId(
  messages: ChatMessage[],
  target: ChatMessage,
  serverId: number,
): ChatMessage[] {
  if (target.serverId !== undefined) return messages;
  return messages.map((message) =>
    message.id === target.id ? { ...message, serverId } : message,
  );
}

/** Appends a content delta onto the last text part, or starts a new one. */
function appendTextDelta(parts: MessagePart[], delta: string): MessagePart[] {
  const last = parts[parts.length - 1];
  if (last?.type === "text") {
    return [...parts.slice(0, -1), { type: "text", content: last.content + delta }];
  }
  return [...parts, { type: "text", content: delta }];
}

function updateLastAssistant(
  messages: ChatMessage[],
  updater: (message: ChatMessage) => ChatMessage,
): ChatMessage[] {
  let next = messages;
  const last = messages[messages.length - 1];
  if (!last || last.role !== "assistant" || !last.isStreaming) {
    next = [...messages, streamingAssistant()];
  }
  const assistantId = next[next.length - 1]?.id;
  return next.map((message) => (message.id === assistantId ? updater(message) : message));
}

export type ConversationThreadEvent = (ChatStreamEvent & { cursor?: string }) | UserMessageEvent;

/**
 * Marks the last (or a freshly-started) assistant message as failed. Used
 * both for a live `error` stream event and, from `use-chat-thread.ts`, for
 * a `sendMessage` POST that was rejected (403/409) before any SSE event
 * arrived -- the direct replacement for the old WS `rejected` event, which
 * no longer exists in the SSE wire vocabulary.
 */
export function markLastAssistantErrored(messages: ChatMessage[], detail: string): ChatMessage[] {
  return updateLastAssistant(messages, (message) => ({
    ...message,
    error: detail,
    isStreaming: false,
    activeToolName: undefined,
  }));
}

/**
 * Applies one SSE `turn` event onto the thread. A `user_message` that
 * matches the optimistic bubble already on screen is ignored; the same
 * event on another window appends the user text and a streaming assistant.
 * Does not handle `conversation_updated` -- that event patches the sidebar
 * list (`useConversationList.applyConversationUpdate`), not this thread.
 */
export function applyLiveEvent(
  messages: ChatMessage[],
  event: ConversationThreadEvent,
): ChatMessage[] {
  if (event.type === "user_message") {
    const last = messages[messages.length - 1];
    const previous = messages[messages.length - 2];
    if (
      last?.role === "assistant" &&
      last.isStreaming &&
      previous?.role === "user" &&
      textOf(previous) === event.content
    ) {
      return withServerId(messages, previous, event.message_id);
    }
    if (last?.role === "user" && textOf(last) === event.content) {
      return [...withServerId(messages, last, event.message_id), streamingAssistant()];
    }
    return [
      ...messages,
      userMessage(event.content, event.message_id, event.metadata),
      streamingAssistant(),
    ];
  }

  switch (event.type) {
    case "reasoning_delta":
      return updateLastAssistant(messages, (message) => ({
        ...message,
        reasoning: (message.reasoning ?? "") + event.content,
      }));
    case "content_delta":
      return updateLastAssistant(messages, (message) => ({
        ...message,
        parts: appendTextDelta(message.parts, event.content),
      }));
    case "tool_call":
      return updateLastAssistant(messages, (message) => ({
        ...message,
        activeToolName: event.name,
      }));
    case "widget_ready": {
      const result = messagePartSchema.safeParse(event.part);
      if (!result.success) return messages;
      return updateLastAssistant(messages, (message) => ({
        ...message,
        parts: [...message.parts, result.data],
      }));
    }
    case "cap_reached":
      return updateLastAssistant(messages, (message) => ({
        ...message,
        parts: [{ type: "text", content: event.content }],
        clarification: event.clarification,
        activeToolName: undefined,
      }));
    case "message_done":
      return updateLastAssistant(messages, (message) => ({
        ...message,
        parts: message.clarification ? message.parts : parseMessageParts(event.parts),
        isStreaming: false,
        activeToolName: undefined,
      }));
    case "error":
      return markLastAssistantErrored(messages, event.detail);
    default:
      return messages;
  }
}

export function isTerminalLiveEvent(event: ConversationThreadEvent): boolean {
  return event.type === "message_done" || event.type === "error";
}
