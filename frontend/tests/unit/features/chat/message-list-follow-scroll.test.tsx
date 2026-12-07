import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MessageList } from "@/features/chat/components/message-list";
import type { ChatMessage } from "@/features/chat/types";

/** Captures the list's ResizeObserver so a test can report "the content grew". */
let reportResize: () => void = () => {};

class FakeResizeObserver {
  constructor(callback: ResizeObserverCallback) {
    reportResize = () => callback([], this as unknown as ResizeObserver);
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

const streamingThread: ChatMessage[] = [
  { id: "q1", role: "user", parts: [{ type: "text", content: "Analyze France" }] },
  {
    id: "a1",
    role: "assistant",
    isStreaming: true,
    parts: [{ type: "text", content: "France reached the semi-finals" }],
  },
];

function renderInScrollContainer() {
  const view = render(
    <div data-chat-scroll-container>
      <MessageList
        conversationId={null}
        messages={streamingThread}
        openEntity={null}
        onOpenEntity={vi.fn()}
      />
    </div>,
  );
  const container = view.container.querySelector<HTMLElement>("[data-chat-scroll-container]")!;
  return { container };
}

function scrollTo(container: HTMLElement, distanceFromBottom: number) {
  Object.defineProperty(container, "scrollHeight", { configurable: true, value: 2000 });
  Object.defineProperty(container, "clientHeight", { configurable: true, value: 600 });
  container.scrollTop = 2000 - 600 - distanceFromBottom;
  fireEvent.scroll(container);
}

describe("MessageList follows the answer as it grows", () => {
  const scrollIntoView = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    Element.prototype.scrollIntoView = scrollIntoView;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    scrollIntoView.mockClear();
  });

  it("scrolls to the bottom whenever the revealed content grows", () => {
    renderInScrollContainer();
    scrollIntoView.mockClear();

    act(() => reportResize());

    expect(scrollIntoView).toHaveBeenCalledWith({ block: "end" });
  });

  it("does not pull the user back down after they scrolled up to read", () => {
    const { container } = renderInScrollContainer();
    scrollTo(container, 0);
    fireEvent.wheel(container, { deltaY: -120 });
    scrollTo(container, 400);
    scrollIntoView.mockClear();

    act(() => reportResize());

    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("keeps following when content growth fires a scroll event far from the new bottom", () => {
    const { container } = renderInScrollContainer();
    scrollTo(container, 0);
    // Content grew by 500px below the view: same scrollTop, now far from the bottom.
    Object.defineProperty(container, "scrollHeight", { configurable: true, value: 2500 });
    fireEvent.scroll(container);
    scrollIntoView.mockClear();

    act(() => reportResize());

    expect(scrollIntoView).toHaveBeenCalledWith({ block: "end" });
  });

  it("keeps following when content above shrinks and the browser moves the scroll up", () => {
    const { container } = renderInScrollContainer();
    scrollTo(container, 0);
    // e.g. the "Using tool…" indicator disappears while text keeps revealing:
    // scroll anchoring lowers scrollTop with no user input.
    scrollTo(container, 400);
    scrollIntoView.mockClear();

    act(() => reportResize());

    expect(scrollIntoView).toHaveBeenCalledWith({ block: "end" });
  });

  it("resumes following once the user scrolls back to the bottom", () => {
    const { container } = renderInScrollContainer();
    scrollTo(container, 0);
    fireEvent.wheel(container, { deltaY: -120 });
    scrollTo(container, 400);
    scrollTo(container, 10);
    scrollIntoView.mockClear();

    act(() => reportResize());

    expect(scrollIntoView).toHaveBeenCalledWith({ block: "end" });
  });

  it("offers a way back to the latest message after the user scrolls up, and follows again once used", () => {
    const { container } = renderInScrollContainer();
    const jumpToLatest = screen.getByRole("button", { name: "Jump to latest", hidden: true });
    expect(jumpToLatest).toHaveClass("invisible");

    scrollTo(container, 0);
    fireEvent.wheel(container, { deltaY: -120 });
    scrollTo(container, 400);
    expect(jumpToLatest).not.toHaveClass("invisible");

    scrollIntoView.mockClear();
    fireEvent.click(jumpToLatest);

    expect(scrollIntoView).toHaveBeenCalledWith({ block: "end", behavior: "smooth" });
    expect(jumpToLatest).toHaveClass("invisible");
    scrollIntoView.mockClear();
    act(() => reportResize());
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "end" });
  });
});
