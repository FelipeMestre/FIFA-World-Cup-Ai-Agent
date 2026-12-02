import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { sampleTeam } from "@/features/chat/sample-data/team";
import type { ChatMessage, EntityRef } from "@/features/chat/types";

const recordAnswerFeedbackMock = vi.fn(async () => {});
vi.mock("@/features/chat/api/record-answer-feedback", () => ({
  recordAnswerFeedback: (...args: unknown[]) => recordAnswerFeedbackMock(...(args as [])),
}));

const { MessageList } = await import("@/features/chat/components/message-list");

const CONVERSATION_ID = "550e8400-e29b-41d4-a716-446655440000";

function thread(serverId?: number): ChatMessage[] {
  return [
    { id: "q1", serverId, role: "user", parts: [{ type: "text", content: "Who won?" }] },
    { id: "a1", role: "assistant", parts: [{ type: "text", content: "Argentina" }] },
  ];
}

function renderList(
  messages: ChatMessage[],
  onRegenerate = vi.fn(),
  openEntity: EntityRef | null = null,
) {
  render(
    <MessageList
      conversationId={CONVERSATION_ID}
      messages={messages}
      openEntity={openEntity}
      onOpenEntity={vi.fn()}
      onRegenerate={onRegenerate}
    />,
  );
  return { onRegenerate };
}

describe("MessageList answer feedback", () => {
  beforeEach(() => {
    recordAnswerFeedbackMock.mockClear();
    Element.prototype.scrollIntoView = vi.fn();
  });

  it("records a thumbs-up rating, then re-sends it with the optional comment", () => {
    renderList(thread(7));

    fireEvent.click(screen.getByRole("button", { name: "Good answer" }));
    expect(recordAnswerFeedbackMock).toHaveBeenCalledWith(CONVERSATION_ID, 7, "answer_rating", {
      value: true,
    });
    expect(screen.getByRole("button", { name: "Good answer" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    fireEvent.change(screen.getByLabelText("Feedback comment"), {
      target: { value: "Spot on" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(recordAnswerFeedbackMock).toHaveBeenLastCalledWith(
      CONVERSATION_ID,
      7,
      "answer_rating",
      { value: true, comment: "Spot on" },
    );
    expect(screen.queryByLabelText("Feedback comment")).not.toBeInTheDocument();
  });

  it("records a thumbs-down rating as value false", () => {
    renderList(thread(7));
    fireEvent.click(screen.getByRole("button", { name: "Bad answer" }));
    expect(recordAnswerFeedbackMock).toHaveBeenCalledWith(CONVERSATION_ID, 7, "answer_rating", {
      value: false,
    });
  });

  it("records answer_copied after a successful copy", async () => {
    Object.assign(navigator, { clipboard: { writeText: vi.fn(async () => {}) } });
    renderList(thread(7));

    fireEvent.click(screen.getByRole("button", { name: "Copy answer" }));
    await waitFor(() =>
      expect(recordAnswerFeedbackMock).toHaveBeenCalledWith(CONVERSATION_ID, 7, "answer_copied", undefined),
    );
  });

  it("records answer_regenerated for the turn, then regenerates the question", () => {
    const { onRegenerate } = renderList(thread(7));

    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(recordAnswerFeedbackMock).toHaveBeenCalledWith(
      CONVERSATION_ID,
      7,
      "answer_regenerated",
      undefined,
    );
    expect(onRegenerate).toHaveBeenCalledWith("Who won?");
  });

  it("skips feedback while the turn has no server id yet, without blocking regenerate", () => {
    const { onRegenerate } = renderList(thread(undefined));

    fireEvent.click(screen.getByRole("button", { name: "Good answer" }));
    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(recordAnswerFeedbackMock).not.toHaveBeenCalled();
    expect(onRegenerate).toHaveBeenCalledWith("Who won?");
  });

  it("records widget_details_opened only when the click opens the panel", () => {
    const messages = thread(7);
    messages[1] = { ...messages[1], parts: [{ type: "team_widget", data: sampleTeam }] };
    renderList(messages);

    fireEvent.click(screen.getByRole("button", { name: /View full details/ }));
    expect(recordAnswerFeedbackMock).toHaveBeenCalledWith(
      CONVERSATION_ID,
      7,
      "widget_details_opened",
      undefined,
    );
  });

  it("does not record widget_details_opened when clicking the entity already shown", () => {
    const messages = thread(7);
    messages[1] = { ...messages[1], parts: [{ type: "team_widget", data: sampleTeam }] };
    renderList(messages, vi.fn(), { type: "team", id: sampleTeam.id });

    fireEvent.click(screen.getByRole("button", { name: /Showing in panel/ }));
    expect(recordAnswerFeedbackMock).not.toHaveBeenCalled();
  });
});
