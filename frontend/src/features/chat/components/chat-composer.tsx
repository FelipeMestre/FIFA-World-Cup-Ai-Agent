"use client";

import { useImperativeHandle, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { ArrowUp, Loader2 } from "lucide-react";

import { searchMatches } from "@/features/chat/api/search-matches";
import {
  EntityChipSelector,
  type EntityOption,
} from "@/features/chat/components/entity-chip-selector";
import { cn } from "@/lib/utils";

export interface ChatComposerHandle {
  focus: () => void;
}

/**
 * `centered` sits in the middle of the empty state on desktop; `docked` is the
 * bar under an active thread. On mobile both dock to the bottom edge.
 */
export type ComposerPlacement = "centered" | "docked";

/**
 * The one chat input, for the empty state and the active thread alike. It is a
 * single instance on purpose: the draft and the match chip survive the first
 * send, and the chip stays visible (and clearable) for as long as its match is
 * being sent along with follow-ups.
 *
 * Typing stays enabled while an answer streams; only sending waits for it.
 */
export function ChatComposer({
  ref,
  placement,
  isAnswering,
  selectedMatch,
  onSelectedMatchChange,
  onSubmit,
}: {
  ref?: Ref<ChatComposerHandle>;
  placement: ComposerPlacement;
  isAnswering: boolean;
  selectedMatch: EntityOption[];
  onSelectedMatchChange: (next: EntityOption[]) => void;
  /** Receives the trimmed draft; empty when only a match is selected. */
  onSubmit: (message: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => ({ focus: () => textareaRef.current?.focus() }), []);

  const isCentered = placement === "centered";
  const canSend = !isAnswering && (draft.trim().length > 0 || selectedMatch.length > 0);
  const inputLabel = isCentered ? "Ask a question" : "Ask a follow-up";

  function send() {
    if (!canSend) return;
    onSubmit(draft.trim());
    setDraft("");
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter also confirms an IME candidate; that keystroke must not send.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  }

  return (
    <div
      className={cn(
        // Docked: a solid bar the thread scrolls under, with a short fade
        // above it instead of a hard edge.
        "relative z-20 w-full shrink-0 bg-surface-950 px-ds-4 pt-ds-2 pb-ds-4 md:px-ds-6 md:pb-ds-6",
        "before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-ds-8 before:bg-linear-to-t before:from-surface-950 before:to-transparent",
        isCentered && "md:bg-transparent md:px-ds-12 md:py-0 md:before:hidden",
      )}
    >
      <div
        className={cn(
          // A flat, square command bar. Focus thickens its frame from one
          // hairline to two in the focus color, with no glow.
          "mx-auto flex w-full max-w-[760px] flex-col border border-border-strong bg-surface-900 transition-[border-color,box-shadow] duration-150 ease-out focus-within:border-accent-live focus-within:ring-1 focus-within:ring-accent-live",
          isCentered && "md:max-w-[920px]",
        )}
      >
        <label htmlFor="chat-composer" className="sr-only">
          {inputLabel}
        </label>
        <textarea
          ref={textareaRef}
          id="chat-composer"
          rows={isCentered ? 2 : 1}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={isCentered ? "Ask about a team, match or player…" : "Ask a follow-up…"}
          className={cn(
            // Grows with the text up to max-h, then scrolls. Browsers without
            // field-sizing fall back to the `rows` height.
            "field-sizing-content max-h-48 w-full resize-none bg-transparent px-ds-5 pt-ds-4 pb-ds-1 text-body-lg text-ink-primary placeholder:text-ink-muted focus:outline-none",
            isCentered && "md:min-h-[76px]",
          )}
        />
        <div className="flex items-center gap-ds-2 py-ds-2 pr-ds-2 pl-ds-3">
          <EntityChipSelector
            label="Match"
            placeholder="Search matches…"
            maxSelected={1}
            selected={selectedMatch}
            onChange={onSelectedMatchChange}
            searchFn={searchMatches}
          />
          <div className="grow" />
          <button
            type="button"
            onClick={send}
            disabled={!canSend}
            aria-label={isAnswering ? "Scout is answering" : "Send"}
            className="focus-ring pressable flex h-10 min-w-10 shrink-0 items-center justify-center gap-ds-2 bg-brand px-ds-3 text-label-sm text-on-brand hover:bg-brand-strong disabled:bg-surface-700 disabled:text-ink-muted"
          >
            {/* The visible word matches the accessible name while idle. */}
            {isAnswering ? null : <span className="hidden md:inline">Send</span>}
            {isAnswering ? (
              <Loader2 className="size-[18px] motion-safe:animate-spin" aria-hidden />
            ) : (
              <ArrowUp className="size-4" strokeWidth={2.25} aria-hidden />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
