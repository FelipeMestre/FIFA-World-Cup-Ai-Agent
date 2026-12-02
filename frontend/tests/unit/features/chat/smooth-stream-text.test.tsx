import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  nextRevealIndex,
  useSmoothStreamText,
  visibleText,
} from "@/features/chat/hooks/use-smooth-stream-text";
import { MessagePartView } from "@/features/chat/components/message-part-renderer";
import { sampleTeam } from "@/features/chat/sample-data/team";

const ANSWER = "Argentina beat France on penalties in the final after a 3-3 draw.";

function Probe({ text, isStreaming }: { text: string; isStreaming: boolean }) {
  return <p data-testid="probe">{useSmoothStreamText(text, isStreaming)}</p>;
}

/** Each frame schedules the next one after React commits, so advance one at a time. */
function drainFrames(maxFrames = 1000) {
  for (let frame = 0; frame < maxFrames; frame += 1) {
    act(() => vi.advanceTimersToNextFrame());
  }
}

function mockReducedMotion(reduce: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: reduce && query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

describe("nextRevealIndex", () => {
  it("advances a few characters per frame for a short backlog", () => {
    expect(nextRevealIndex(ANSWER, 0)).toBe(0.5);
  });

  it("never goes past the end of the text", () => {
    expect(nextRevealIndex(ANSWER, ANSWER.length - 1)).toBe(ANSWER.length);
    expect(nextRevealIndex(ANSWER, ANSWER.length)).toBe(ANSWER.length);
  });

  it("catches up faster on a long backlog, but within the per-frame cap", () => {
    const longBurst = "word ".repeat(400);

    const step = nextRevealIndex(longBurst, 0);

    expect(step).toBeGreaterThan(nextRevealIndex(ANSWER, 0));
    expect(step).toBeLessThanOrEqual(6);
  });
});

describe("visibleText", () => {
  it("cuts back to the last whole word", () => {
    expect(visibleText(ANSWER, 12)).toBe("Argentina");
  });

  it("shows nothing until the first word is complete", () => {
    expect(visibleText(ANSWER, 4)).toBe("");
  });

  it("shows the whole text once fully revealed", () => {
    expect(visibleText(ANSWER, ANSWER.length)).toBe(ANSWER);
  });
});

describe("useSmoothStreamText", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
    mockReducedMotion(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("shows replayed (not streaming) text in full immediately", () => {
    render(<Probe text={ANSWER} isStreaming={false} />);

    expect(screen.getByTestId("probe").textContent).toBe(ANSWER);
  });

  it("reveals streamed text progressively until it is complete", () => {
    render(<Probe text={ANSWER} isStreaming />);
    expect(screen.getByTestId("probe").textContent).toBe("");

    for (let frame = 0; frame < 24; frame += 1) act(() => vi.advanceTimersToNextFrame());
    const partial = screen.getByTestId("probe").textContent ?? "";
    expect(partial.length).toBeGreaterThan(0);
    expect(partial.length).toBeLessThan(ANSWER.length);
    expect(ANSWER.startsWith(partial)).toBe(true);

    drainFrames();
    expect(screen.getByTestId("probe").textContent).toBe(ANSWER);
  });

  it("keeps revealing text that arrives after the stream has ended", () => {
    const { rerender } = render(<Probe text="Argentina" isStreaming />);
    rerender(<Probe text={ANSWER} isStreaming={false} />);

    expect(screen.getByTestId("probe").textContent?.length).toBeLessThan(ANSWER.length);
    drainFrames();
    expect(screen.getByTestId("probe").textContent).toBe(ANSWER);
  });

  it("shows the full text at once when the user prefers reduced motion", () => {
    mockReducedMotion(true);

    render(<Probe text={ANSWER} isStreaming />);

    expect(screen.getByTestId("probe").textContent).toBe(ANSWER);
  });
});

describe("MessagePartView widget entrance", () => {
  const part = { type: "team_widget", data: sampleTeam } as const;

  it("marks a widget that arrives while streaming for the entrance transition", () => {
    const { container } = render(
      <MessagePartView part={part} openEntity={null} onOpenEntity={vi.fn()} isStreaming />,
    );

    expect(container.querySelector("[data-stream-enter]")).not.toBeNull();
  });

  it("renders replayed widgets without the entrance transition", () => {
    const { container } = render(
      <MessagePartView part={part} openEntity={null} onOpenEntity={vi.fn()} />,
    );

    expect(container.querySelector("[data-stream-enter]")).toBeNull();
  });
});

describe("MessagePartView when the stream ends", () => {
  it("keeps the same widget element instead of remounting it", () => {
    const part = { type: "team_widget", data: sampleTeam } as const;
    const { container, rerender } = render(
      <MessagePartView part={part} openEntity={null} onOpenEntity={vi.fn()} isStreaming />,
    );
    const widgetBefore = container.firstElementChild?.firstElementChild;

    rerender(<MessagePartView part={part} openEntity={null} onOpenEntity={vi.fn()} />);

    expect(container.firstElementChild?.firstElementChild).toBe(widgetBefore);
    expect(container.querySelector("[data-stream-enter]")).toBeNull();
  });
});
