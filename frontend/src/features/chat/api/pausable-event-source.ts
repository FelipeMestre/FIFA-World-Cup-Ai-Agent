// Every backend stream opens with this frame, carrying the id to resume from
// even before any data frame arrives (see the backend's `sse_stream.py`).
const RESUME_CURSOR_EVENT = "cursor";

export type FrameListeners = Record<string, (message: MessageEvent<string>) => void>;

export interface PausableEventSource {
  close: () => void;
}

/**
 * An `EventSource` that closes while the tab is hidden and reopens when it is
 * visible again, resuming from the last event id it received. On Vercel every
 * open SSE response keeps a function instance's memory reserved and costs
 * Redis reads, so a forgotten background tab must not hold one open.
 *
 * A new `EventSource` cannot set the `Last-Event-ID` header, so the resume id
 * travels as the `lastEventId` query param and the Next.js proxy route turns
 * it back into the header (`lib/api/last-event-id.ts`). While the tab stays
 * visible, the browser's own reconnects keep sending the header as before.
 */
export function openPausableEventSource(
  url: string,
  listeners: FrameListeners,
): PausableEventSource {
  let source: EventSource | null = null;
  let lastEventId = "";

  const open = () => {
    source = new EventSource(lastEventId ? withLastEventId(url, lastEventId) : url);
    source.addEventListener(RESUME_CURSOR_EVENT, (message: MessageEvent<string>) => {
      if (message.lastEventId) lastEventId = message.lastEventId;
    });
    for (const [eventName, listener] of Object.entries(listeners)) {
      source.addEventListener(eventName, (message: MessageEvent<string>) => {
        if (message.lastEventId) lastEventId = message.lastEventId;
        listener(message);
      });
    }
  };

  const pause = () => {
    source?.close();
    source = null;
  };

  const handleVisibilityChange = () => {
    if (document.visibilityState === "hidden") pause();
    else if (!source) open();
  };

  if (document.visibilityState !== "hidden") open();
  document.addEventListener("visibilitychange", handleVisibilityChange);

  return {
    close() {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      pause();
    },
  };
}

function withLastEventId(url: string, lastEventId: string): string {
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}lastEventId=${encodeURIComponent(lastEventId)}`;
}
