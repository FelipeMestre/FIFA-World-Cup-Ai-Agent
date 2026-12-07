"use client";

import { useState, type ReactNode } from "react";
import { Check, ChevronRight, Copy, Loader2, RotateCw } from "lucide-react";

import { AssistantMark } from "@/components/shared/assistant-mark";
import {
  ANSWER_ACTION_BUTTON_CLASS,
  AnswerRating,
} from "@/features/chat/components/answer-feedback";
import { AssistantMarkdown } from "@/features/chat/components/assistant-markdown";
import { useSmoothStreamText } from "@/features/chat/hooks/use-smooth-stream-text";
import type { ChatMessage } from "@/features/chat/types";
import { cn } from "@/lib/utils";

/**
 * The visitor's own message, right-aligned on the violet-tinted user surface.
 * The flattened bottom-right corner (4px against 18px elsewhere) points the
 * bubble at its author, per HomeActive.dc.html.
 */
export function UserBubble({ children }: { children: ReactNode }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[520px] rounded-[18px] rounded-br-[4px] border border-brand/28 bg-chat-user-surface px-[18px] py-3 text-body-lg break-words whitespace-pre-wrap text-ink-primary">
        {children}
      </div>
    </div>
  );
}

/**
 * The assistant's reply (HomeActive.dc.html): an attribution row above the
 * answer, which then runs full width -- not a bubble beside the mark, so the
 * 640px-wide widgets below line up with the prose. When `metadata.matchSelector`
 * is set (the turn's question used the Match chip), a small badge renders
 * below-left of this response showing which match was picked.
 */
export function AssistantBubble({
  children,
  metadata,
}: {
  children: ReactNode;
  metadata?: ChatMessage["metadata"];
}) {
  const matchLabel = metadata?.matchSelector?.label;

  return (
    <div className={`relative flex flex-col gap-3.5${matchLabel ? " pb-5" : ""}`}>
      <div className="flex items-center gap-2.5">
        <AssistantMark size={28} radius="rounded-md" />
        <span className="text-body-md font-semibold text-ink-primary">Scout</span>
      </div>
      {children}
      {matchLabel ? (
        <span className="absolute -bottom-2 left-0 max-w-[420px] truncate rounded-full border border-border-strong bg-surface-800 px-ds-3 py-[2px] text-label-sm text-ink-muted">
          {matchLabel}
        </span>
      ) : null}
    </div>
  );
}

export function AssistantText({
  children,
  isStreaming = false,
}: {
  children: string;
  isStreaming?: boolean;
}) {
  const visibleText = useSmoothStreamText(children, isStreaming);
  // Fixed at mount: live answers fade their words in, replayed ones render plain.
  const [arrivedLive] = useState(isStreaming);
  return (
    <div className="flex max-w-[680px] flex-col gap-ds-3 text-body-lg leading-[26px] text-ink-secondary">
      <AssistantMarkdown content={visibleText} fadeInWords={arrivedLive} />
    </div>
  );
}

/**
 * Shown from the moment a question is sent until the first reasoning, tool
 * call or token arrives, so the wait never looks like nothing happened. The
 * label carries the state; the dots only pulse when motion is allowed.
 */
export function ThinkingIndicator() {
  return (
    <div role="status" className="flex h-[26px] items-center gap-ds-2 text-body-md text-ink-muted">
      <span className="flex items-center gap-ds-1" aria-hidden="true">
        <span className="size-1.5 rounded-full bg-ink-muted motion-safe:animate-thinking-dot" />
        <span className="size-1.5 rounded-full bg-ink-muted [animation-delay:160ms] motion-safe:animate-thinking-dot" />
        <span className="size-1.5 rounded-full bg-ink-muted [animation-delay:320ms] motion-safe:animate-thinking-dot" />
      </span>
      Thinking…
    </div>
  );
}

/**
 * Collapsed-by-default "reasoning trace" region above the final content --
 * fills in incrementally as `reasoning_delta` events arrive, matching the
 * Claude/ChatGPT-style reasoning-trace pattern. Renders nothing once there is
 * no reasoning content.
 */
export function ReasoningBlock({
  content,
  isStreaming,
}: {
  content: string;
  isStreaming?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);

  if (!content) {
    return null;
  }

  return (
    <div className="flex max-w-[640px] flex-col gap-ds-1 text-body-md text-ink-muted">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="focus-ring -ml-ds-1 flex w-fit items-center gap-ds-1 rounded-sm px-ds-1 transition-colors duration-150 ease-out hover:text-ink-primary"
        aria-expanded={expanded}
      >
        <ChevronRight
          className={cn(
            "size-3.5 transition-transform duration-150 ease-out motion-reduce:transition-none",
            expanded && "rotate-90",
          )}
          aria-hidden
        />
        {isStreaming ? "Thinking…" : "Reasoning"}
      </button>
      {expanded ? <p className="whitespace-pre-wrap italic">{content}</p> : null}
    </div>
  );
}

/** What each backend tool is doing, in the reader's words. */
const TOOL_STATUS_LABELS: Record<string, string> = {
  get_team_analysis: "Analyzing the team's tournament",
  get_match_analysis: "Breaking down the match",
  get_player_analysis: "Looking up the player",
  get_player_comparison: "Comparing the players",
  get_team_comparison: "Comparing the teams",
  query_player_stats: "Querying player stats",
  get_current_utc_time: "Checking today's date",
};

/** Falls back to the tool's own name for one this map has not caught up with. */
function toolStatusLabel(toolName: string): string {
  return TOOL_STATUS_LABELS[toolName] ?? `Using ${toolName.replaceAll("_", " ")}`;
}

/** In-progress line while the tool-execution loop dispatches a call. */
export function ToolCallIndicator({ name }: { name: string }) {
  return (
    <div role="status" className="flex h-[26px] items-center gap-ds-2 text-body-md text-ink-muted">
      <Loader2 className="size-3.5 motion-safe:animate-spin" aria-hidden />
      <span>{toolStatusLabel(name)}…</span>
    </div>
  );
}

/**
 * Copy / regenerate / rating row under a finished answer (HomeActive.dc.html).
 * The design also shows a follow-up suggestion here; the backend sends no
 * such field, so it is left out rather than faked.
 */
export function AnswerActions({
  answerText,
  onRegenerate,
  onCopied,
  onRate,
}: {
  answerText: string;
  onRegenerate?: () => void;
  onCopied?: () => void;
  onRate?: (value: boolean, comment?: string) => void;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(answerText);
      setCopied(true);
      onCopied?.();
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard is unavailable without a secure context or permission;
      // silently leaving the button idle is better than an error toast here.
    }
  }

  return (
    <div className="-ml-ds-2 flex flex-wrap items-center gap-ds-1 text-ink-muted">
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? "Answer copied" : "Copy answer"}
        title="Copy"
        className={ANSWER_ACTION_BUTTON_CLASS}
      >
        {copied ? (
          <Check className="size-4 text-data-positive" aria-hidden />
        ) : (
          <Copy className="size-4" aria-hidden />
        )}
      </button>
      {onRegenerate ? (
        <button
          type="button"
          onClick={onRegenerate}
          aria-label="Regenerate"
          title="Regenerate"
          className={ANSWER_ACTION_BUTTON_CLASS}
        >
          <RotateCw className="size-4" aria-hidden />
        </button>
      ) : null}
      {onRate ? <AnswerRating onRate={onRate} /> : null}
    </div>
  );
}

/**
 * Subtle inline note for the tool loop's iteration-cap clarification ask --
 * visually distinct from the assistant's main text, but not a full
 * error/alert state.
 */
export function ClarificationNote({ children }: { children: ReactNode }) {
  return (
    <div className="max-w-[640px] border-l-2 border-border-subtle pl-3 text-body-md italic text-ink-secondary">
      {children}
    </div>
  );
}
