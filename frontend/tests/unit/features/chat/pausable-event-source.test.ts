import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { openPausableEventSource } from "@/features/chat/api/pausable-event-source";

/**
 * jsdom has no `EventSource`, so a minimal stand-in records what the code
 * under test opens, closes and listens to. Only the browser API is faked;
 * the visibility handling being tested is the real implementation.
 */
class FakeEventSource {
  static instances: FakeEventSource[] = [];
  readonly url: string;
  closed = false;
  private readonly listeners = new Map<string, ((message: MessageEvent<string>) => void)[]>();

  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
  }

  addEventListener(eventName: string, listener: (message: MessageEvent<string>) => void) {
    this.listeners.set(eventName, [...(this.listeners.get(eventName) ?? []), listener]);
  }

  close() {
    this.closed = true;
  }

  emit(eventName: string, data: string, lastEventId: string) {
    const message = new MessageEvent<string>(eventName, { data, lastEventId });
    for (const listener of this.listeners.get(eventName) ?? []) listener(message);
  }
}

let visibility: DocumentVisibilityState = "visible";

function setVisibility(state: DocumentVisibilityState) {
  visibility = state;
  document.dispatchEvent(new Event("visibilitychange"));
}

function openSources() {
  return FakeEventSource.instances.filter((source) => !source.closed);
}

beforeEach(() => {
  FakeEventSource.instances = [];
  visibility = "visible";
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => visibility,
  });
  globalThis.EventSource = FakeEventSource as unknown as typeof EventSource;
});

afterEach(() => {
  Reflect.deleteProperty(document, "visibilityState");
});

describe("openPausableEventSource", () => {
  it("opens immediately while the tab is visible and delivers frames", () => {
    const received: string[] = [];
    const connection = openPausableEventSource("/api/users/events", {
      conversation_created: (message) => received.push(message.data),
    });

    FakeEventSource.instances[0].emit("conversation_created", "first", "1-0");

    expect(FakeEventSource.instances.map((source) => source.url)).toEqual(["/api/users/events"]);
    expect(received).toEqual(["first"]);
    connection.close();
  });

  it("closes while hidden and resumes from the last event id when visible again", () => {
    const received: string[] = [];
    const connection = openPausableEventSource("/api/conversations/abc/events", {
      turn: (message) => received.push(message.data),
    });
    FakeEventSource.instances[0].emit("turn", "before", "1712-3");

    setVisibility("hidden");
    expect(openSources()).toHaveLength(0);

    setVisibility("visible");
    expect(openSources().map((source) => source.url)).toEqual([
      "/api/conversations/abc/events?lastEventId=1712-3",
    ]);
    openSources()[0].emit("turn", "after", "1712-4");
    expect(received).toEqual(["before", "after"]);
    connection.close();
  });

  it("resumes from the stream's opening cursor before any data frame arrives", () => {
    const received: string[] = [];
    const connection = openPausableEventSource("/api/users/events", {
      conversation_created: (message) => received.push(message.data),
    });
    FakeEventSource.instances[0].emit("cursor", "{}", "1700-0");

    setVisibility("hidden");
    setVisibility("visible");

    expect(openSources().map((source) => source.url)).toEqual([
      "/api/users/events?lastEventId=1700-0",
    ]);
    expect(received).toEqual([]);
    connection.close();
  });

  it("reopens without a resume id when the stream never sent its cursor", () => {
    const connection = openPausableEventSource("/api/users/events", {});

    setVisibility("hidden");
    setVisibility("visible");

    expect(openSources().map((source) => source.url)).toEqual(["/api/users/events"]);
    connection.close();
  });

  it("waits for the tab to become visible before opening", () => {
    visibility = "hidden";
    const connection = openPausableEventSource("/api/users/events", {});
    expect(FakeEventSource.instances).toHaveLength(0);

    setVisibility("visible");
    expect(openSources()).toHaveLength(1);
    connection.close();
  });

  it("stays closed after close(), even when the tab becomes visible", () => {
    const connection = openPausableEventSource("/api/users/events", {});

    connection.close();
    setVisibility("hidden");
    setVisibility("visible");

    expect(openSources()).toHaveLength(0);
    expect(FakeEventSource.instances).toHaveLength(1);
  });
});
