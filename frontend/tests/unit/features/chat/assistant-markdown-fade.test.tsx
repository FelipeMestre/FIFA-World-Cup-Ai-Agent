import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AssistantMarkdown } from "@/features/chat/components/assistant-markdown";

const WORD_SELECTOR = "[data-stream-word]";

describe("AssistantMarkdown word fade-in", () => {
  it("wraps each streamed word so it can fade in, keeping the text intact", () => {
    const { container } = render(
      <AssistantMarkdown content="Argentina won the **final**." fadeInWords />,
    );

    const words = [...container.querySelectorAll(WORD_SELECTOR)].map((word) => word.textContent);
    expect(words).toEqual(["Argentina", "won", "the", "final", "."]);
    expect(container.textContent).toBe("Argentina won the final.");
    expect(container.querySelector("strong")?.textContent).toBe("final");
  });

  it("keeps already shown words mounted so only new words animate", () => {
    const { container, rerender } = render(
      <AssistantMarkdown content="Argentina won" fadeInWords />,
    );
    const firstWord = container.querySelector(WORD_SELECTOR);

    rerender(<AssistantMarkdown content="Argentina won the final" fadeInWords />);

    expect(container.querySelector(WORD_SELECTOR)).toBe(firstWord);
    expect(container.querySelectorAll(WORD_SELECTOR)).toHaveLength(4);
  });

  it("leaves code untouched", () => {
    const { container } = render(<AssistantMarkdown content="Run `pytest -q` now" fadeInWords />);

    expect(container.querySelector("code")?.querySelector(WORD_SELECTOR)).toBeNull();
    expect(container.querySelector("code")?.textContent).toBe("pytest -q");
  });

  it("renders replayed answers without word wrappers", () => {
    const { container } = render(<AssistantMarkdown content="Argentina won the final." />);

    expect(container.querySelector(WORD_SELECTOR)).toBeNull();
  });
});
