// A Redis stream entry id (`<ms>-<seq>`), the only cursor the backend accepts.
const STREAM_ID_PATTERN = /^\d+-\d+$/;

/**
 * The SSE resume cursor for a proxied events request: the `Last-Event-ID`
 * header the browser sends on its own reconnects, or else the `lastEventId`
 * query param a freshly reopened `EventSource` sends (it cannot set headers --
 * see `features/chat/api/pausable-event-source.ts`). Anything that is not a
 * stream id is dropped rather than forwarded to the backend as a header.
 */
export function resolveLastEventId(request: Request): string | null {
  const lastEventId =
    request.headers.get("Last-Event-ID") ?? new URL(request.url).searchParams.get("lastEventId");
  return lastEventId && STREAM_ID_PATTERN.test(lastEventId) ? lastEventId : null;
}
