"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { ChatMessage } from "@/features/chat/types";

/**
 * How close to the bottom (in px) counts as "at the bottom" -- both for
 * deciding the user hasn't scrolled away, and for deciding a manual scroll
 * back down re-engages auto-follow.
 */
const STICK_TO_BOTTOM_THRESHOLD_PX = 48;

/** How long after a wheel/touch/key/pointer input a scroll counts as the user's. */
const USER_SCROLL_INTENT_MS = 300;
const SCROLL_UP_KEYS = new Set(["ArrowUp", "PageUp", "Home"]);

/**
 * Keeps the chat scrolled to the newest content while it arrives -- new
 * messages, and the answer growing between message updates (paced text,
 * word fade-ins, card entrances) -- unless the user scrolled up to read.
 * Returns the refs for the list (observed for growth) and the bottom sentinel,
 * plus `isFollowing` and `jumpToLatest` for a "back to the newest" control.
 */
export function useFollowScroll(messages: ChatMessage[]) {
  const bottomRef = useRef<HTMLDivElement>(null);
  // Whether the view should keep following new content. Starts true (land
  // at the bottom of an existing thread / follow a fresh reply), flips to
  // false the moment the user scrolls away from the bottom, and only flips
  // back once they scroll back down themselves -- sending another message
  // does NOT re-enable it, so a reply that streams in while the user is
  // reading something above never yanks them back down.
  const stickToBottomRef = useRef(true);
  // Mirrors the ref for rendering: the ref is what the scroll effects read.
  const [isFollowing, setIsFollowing] = useState(true);

  useEffect(() => {
    const container = bottomRef.current?.closest<HTMLElement>(
      "[data-chat-scroll-container]",
    );
    if (!container) return;

    // Only a scroll the *user* drives upward leaves the bottom. Growing or
    // shrinking content (and the browser's scroll anchoring) also moves the
    // scroll position, so a scrollTop drop alone must not stop the follow.
    let lastScrollTop = container.scrollTop;
    let userIsScrolling = false;
    let pointerHeld = false;
    let intentTimer: number | undefined;
    const markUserIntent = () => {
      userIsScrolling = true;
      window.clearTimeout(intentTimer);
      intentTimer = window.setTimeout(() => {
        userIsScrolling = pointerHeld;
      }, USER_SCROLL_INTENT_MS);
    };
    const handlePointerDown = () => {
      pointerHeld = true;
      markUserIntent();
    };
    const handlePointerUp = () => {
      pointerHeld = false;
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (SCROLL_UP_KEYS.has(event.key)) markUserIntent();
    };
    const handleScroll = () => {
      const distanceFromBottom =
        container.scrollHeight - container.scrollTop - container.clientHeight;
      if (distanceFromBottom <= STICK_TO_BOTTOM_THRESHOLD_PX) {
        stickToBottomRef.current = true;
      } else if (userIsScrolling && container.scrollTop < lastScrollTop) {
        stickToBottomRef.current = false;
      }
      setIsFollowing(stickToBottomRef.current);
      lastScrollTop = container.scrollTop;
    };

    container.addEventListener("wheel", markUserIntent, { passive: true });
    container.addEventListener("touchmove", markUserIntent, { passive: true });
    container.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("keydown", handleKeyDown);
    container.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.clearTimeout(intentTimer);
      container.removeEventListener("scroll", handleScroll);
      container.removeEventListener("wheel", markUserIntent);
      container.removeEventListener("touchmove", markUserIntent);
      container.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  // Depends on `messages` itself, not `messages.length` -- a streaming
  // reply's content grows in place (same array length, new array/message
  // references on every delta, since state updates are immutable), so
  // keying off length alone only scrolls once per turn, at the moment the
  // empty draft message is appended. Only follows when the user hasn't
  // scrolled away (see `stickToBottomRef` above).
  useEffect(() => {
    if (!stickToBottomRef.current) return;
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  // The answer also grows *between* message updates -- paced text reveal,
  // word fade-ins and card entrances -- so follow the list's real height too.
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      if (stickToBottomRef.current) bottomRef.current?.scrollIntoView({ block: "end" });
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  const jumpToLatest = useCallback(() => {
    stickToBottomRef.current = true;
    setIsFollowing(true);
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    bottomRef.current?.scrollIntoView({ block: "end", behavior: reduceMotion ? "auto" : "smooth" });
  }, []);

  return { listRef, bottomRef, isFollowing, jumpToLatest };
}
