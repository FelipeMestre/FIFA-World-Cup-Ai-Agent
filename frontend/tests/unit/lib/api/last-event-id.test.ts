import { describe, expect, it } from "vitest";

import { resolveLastEventId } from "@/lib/api/last-event-id";

describe("resolveLastEventId", () => {
  it("prefers the Last-Event-ID header the browser sends on its own reconnects", () => {
    const request = new Request("http://app.test/api/users/events?lastEventId=1-1", {
      headers: { "Last-Event-ID": "2-0" },
    });
    expect(resolveLastEventId(request)).toBe("2-0");
  });

  it("falls back to the lastEventId query param a reopened EventSource sends", () => {
    const request = new Request("http://app.test/api/users/events?lastEventId=1712-3");
    expect(resolveLastEventId(request)).toBe("1712-3");
  });

  it("returns null when neither is present", () => {
    expect(resolveLastEventId(new Request("http://app.test/api/users/events"))).toBeNull();
  });

  it("ignores a value that is not a Redis stream id", () => {
    const request = new Request("http://app.test/api/users/events?lastEventId=abc%0D%0Ax");
    expect(resolveLastEventId(request)).toBeNull();
  });
});
