"use client";

import { useEffect, useState } from "react";

import { useMediaQuery } from "@/hooks/use-media-query";

/** Characters revealed per frame when the backlog is small (~30/s at 60fps). */
const MIN_CHARS_PER_FRAME = 0.5;
/** Cap so a large burst still reads as a reveal instead of popping in (~360/s). */
const MAX_CHARS_PER_FRAME = 6;
/** A burst is spread over roughly this many frames (~3s at 60fps). */
const CATCH_UP_FRAMES = 180;

/**
 * Next reveal position (in characters) for streamed text: advances
 * proportionally to the backlog, so the reveal never lags far behind the
 * model, within a min/max pace.
 */
export function nextRevealIndex(text: string, shown: number): number {
  const backlog = text.length - shown;
  if (backlog <= 0) return text.length;

  const step = Math.min(
    MAX_CHARS_PER_FRAME,
    Math.max(MIN_CHARS_PER_FRAME, backlog / CATCH_UP_FRAMES),
  );
  const next = shown + step;
  // Under one character left: finish instead of creeping by fractions.
  return text.length - next < 1 ? text.length : next;
}

/** The revealed text, cut back to the last whole word so words never appear half-typed. */
export function visibleText(text: string, shown: number): string {
  if (shown >= text.length) return text;
  const lastBreak = text.slice(0, shown + 1).search(/\s\S*$/);
  return lastBreak < 0 ? "" : text.slice(0, lastBreak);
}

/**
 * Paces streamed assistant text. Server-sent deltas arrive in bursts; showing
 * them as they land makes text jump in by blocks. This reveals the received
 * text at a steady, backlog-aware rate instead. Text that was not streaming
 * when it mounted (a replayed conversation) shows in full immediately, and
 * reduced-motion users always get the full text.
 */
export function useSmoothStreamText(text: string, isStreaming: boolean): string {
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [shown, setShown] = useState(() => (isStreaming ? 0 : text.length));

  useEffect(() => {
    if (reduceMotion || shown >= text.length) return;
    const frame = requestAnimationFrame(() => setShown((prev) => nextRevealIndex(text, prev)));
    return () => cancelAnimationFrame(frame);
  }, [text, shown, reduceMotion]);

  return reduceMotion ? text : visibleText(text, shown);
}
