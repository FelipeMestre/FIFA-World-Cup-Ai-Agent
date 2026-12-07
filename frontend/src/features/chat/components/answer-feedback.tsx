"use client";

import { useState, type FormEvent } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Matches the backend's `comment` max length for `answer_rating`. */
const FEEDBACK_COMMENT_MAX_LENGTH = 1000;

/**
 * The icon buttons under an answer (copy, regenerate, thumbs). 44px on touch
 * layouts, 32px with a pointer. A pressed rating fills its icon, so the state
 * is not carried by color alone.
 */
export const ANSWER_ACTION_BUTTON_CLASS =
  "focus-ring pressable flex size-11 items-center justify-center rounded-md hover:bg-surface-800 hover:text-ink-primary aria-pressed:text-ink-primary aria-pressed:[&_svg]:fill-current md:size-8";

/**
 * Thumbs up / down under a finished answer. A click rates immediately; the
 * optional comment that follows re-sends the same rating with the text.
 * Rendered inside `AnswerActions`' wrapping row, so the comment form
 * (`basis-full`) drops onto its own line below the icons.
 */
export function AnswerRating({ onRate }: { onRate: (value: boolean, comment?: string) => void }) {
  const [rating, setRating] = useState<boolean | null>(null);
  const [isCommenting, setIsCommenting] = useState(false);
  const [comment, setComment] = useState("");

  function rate(value: boolean) {
    if (rating === value) return;
    setRating(value);
    setIsCommenting(true);
    onRate(value);
  }

  function submitComment(event: FormEvent) {
    event.preventDefault();
    const trimmed = comment.trim();
    if (rating !== null && trimmed) onRate(rating, trimmed);
    setIsCommenting(false);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => rate(true)}
        aria-label="Good answer"
        title="Good answer"
        aria-pressed={rating === true}
        className={ANSWER_ACTION_BUTTON_CLASS}
      >
        <ThumbsUp className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        onClick={() => rate(false)}
        aria-label="Bad answer"
        title="Bad answer"
        aria-pressed={rating === false}
        className={ANSWER_ACTION_BUTTON_CLASS}
      >
        <ThumbsDown className="size-4" aria-hidden />
      </button>
      {isCommenting ? (
        <form onSubmit={submitComment} className="flex basis-full items-center gap-ds-2 pt-ds-1">
          <Input
            autoFocus
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            maxLength={FEEDBACK_COMMENT_MAX_LENGTH}
            placeholder="Tell us more (optional)"
            aria-label="Feedback comment"
            className="max-w-[420px]"
          />
          <Button type="submit" size="sm">
            Send
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setIsCommenting(false)}>
            Dismiss
          </Button>
        </form>
      ) : null}
    </>
  );
}
