import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ChatComposer } from "@/features/chat/components/chat-composer";
import type { EntityOption } from "@/features/chat/components/entity-chip-selector";

function renderComposer({
  isAnswering = false,
  selectedMatch = [],
}: { isAnswering?: boolean; selectedMatch?: EntityOption[] } = {}) {
  const onSubmit = vi.fn();
  render(
    <ChatComposer
      placement="docked"
      isAnswering={isAnswering}
      selectedMatch={selectedMatch}
      onSelectedMatchChange={vi.fn()}
      onSubmit={onSubmit}
    />,
  );
  return { onSubmit, input: screen.getByLabelText("Ask a follow-up") as HTMLTextAreaElement };
}

describe("ChatComposer", () => {
  it("sends the trimmed draft on Enter and clears the input", () => {
    const { onSubmit, input } = renderComposer();

    fireEvent.change(input, { target: { value: "  How did Spain do?  " } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onSubmit).toHaveBeenCalledExactlyOnceWith("How did Spain do?");
    expect(input.value).toBe("");
  });

  it("treats Shift+Enter and an IME confirmation as typing, not sending", () => {
    const { onSubmit, input } = renderComposer();
    fireEvent.change(input, { target: { value: "Spain" } });

    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });

    expect(onSubmit).not.toHaveBeenCalled();
    expect(input.value).toBe("Spain");
  });

  it("keeps the input usable while an answer streams, and holds the send until it ends", () => {
    const { onSubmit, input } = renderComposer({ isAnswering: true });

    fireEvent.change(input, { target: { value: "And France?" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(input).toBeEnabled();
    expect(input.value).toBe("And France?");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Scout is answering" })).toBeDisabled();
  });

  it("sends with no text when a match is selected, and shows the chip so it can be cleared", () => {
    const { onSubmit } = renderComposer({
      selectedMatch: [{ id: "64", name: "France vs Spain" }],
    });

    expect(screen.getByText("France vs Spain")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear Match" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(onSubmit).toHaveBeenCalledExactlyOnceWith("");
  });

  it("disables the send button while there is nothing to send", () => {
    renderComposer();

    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  });
});
