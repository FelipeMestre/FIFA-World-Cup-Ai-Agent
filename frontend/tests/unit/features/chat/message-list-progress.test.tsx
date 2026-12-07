import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MessageList } from "@/features/chat/components/message-list";
import type { ChatMessage } from "@/features/chat/types";

const question: ChatMessage = {
  id: "q1",
  role: "user",
  parts: [{ type: "text", content: "Analyze France" }],
};

function renderThread(answer: Partial<ChatMessage>) {
  const messages: ChatMessage[] = [
    question,
    { id: "a1", role: "assistant", parts: [], isStreaming: true, ...answer },
  ];
  return render(
    <MessageList conversationId={null} messages={messages} openEntity={null} onOpenEntity={vi.fn()} />,
  );
}

describe("MessageList progress while the answer arrives", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it("shows a thinking status from the send until the first output", () => {
    renderThread({ reasoning: "" });

    expect(screen.getByRole("status")).toHaveTextContent("Thinking…");
  });

  it("drops the thinking status once text starts arriving", () => {
    renderThread({ parts: [{ type: "text", content: "France reached the semi-finals" }] });

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("names the running tool in plain words instead of its identifier", () => {
    renderThread({ activeToolName: "get_team_analysis" });

    expect(screen.getByRole("status")).toHaveTextContent("Analyzing the team's tournament…");
  });

  it("falls back to a readable form of a tool name it has no label for", () => {
    renderThread({ activeToolName: "get_referee_report" });

    expect(screen.getByRole("status")).toHaveTextContent("Using get referee report…");
  });
});
