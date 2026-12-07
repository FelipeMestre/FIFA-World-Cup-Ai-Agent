"use client";

import { AlertCircle, ArrowDown } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AnswerActions,
  AssistantBubble,
  ClarificationNote,
  ReasoningBlock,
  ThinkingIndicator,
  ToolCallIndicator,
  UserQuestion,
} from "@/features/chat/components/chat-bubble";
import { MessagePartView } from "@/features/chat/components/message-part-renderer";
import {
  recordAnswerFeedback,
  type AnswerFeedbackOptions,
  type AnswerFeedbackSignal,
} from "@/features/chat/api/record-answer-feedback";
import { useFollowScroll } from "@/features/chat/hooks/use-follow-scroll";
import type { ChatMessage, EntityRef } from "@/features/chat/types";
import { cn } from "@/lib/utils";

function isSameEntity(a: EntityRef | null, b: EntityRef): boolean {
  return a?.type === b.type && a.id === b.id;
}

interface Turn {
  id: string;
  question?: ChatMessage;
  answer?: ChatMessage;
}

/**
 * HomeActive.dc.html renders the thread as question/answer turns rather than
 * a flat message list, which is what gives it the wider gap between turns
 * than within one. A user message opens a turn; the assistant reply that
 * follows closes it.
 */
function groupIntoTurns(messages: ChatMessage[]): Turn[] {
  const turns: Turn[] = [];
  for (const message of messages) {
    const current = turns[turns.length - 1];
    if (message.role === "user" || !current || current.answer) {
      turns.push({
        id: message.id,
        question: message.role === "user" ? message : undefined,
        answer: message.role === "user" ? undefined : message,
      });
    } else {
      current.answer = message;
    }
  }
  return turns;
}

/** True from the send until the answer's first reasoning, tool call or part. */
function isAwaitingFirstOutput(answer: ChatMessage): boolean {
  return Boolean(
    answer.isStreaming &&
      answer.parts.length === 0 &&
      !answer.reasoning &&
      !answer.activeToolName &&
      !answer.clarification,
  );
}

function textOf(message: ChatMessage | undefined): string {
  if (!message) return "";
  return message.parts
    .map((part) => (part.type === "text" ? part.content : ""))
    .join("")
    .trim();
}

export function MessageList({
  conversationId,
  messages,
  openEntity,
  onOpenEntity,
  onRegenerate,
}: {
  /** Null until the first send mints one; feedback is skipped while null. */
  conversationId: string | null;
  messages: ChatMessage[];
  openEntity: EntityRef | null;
  onOpenEntity: (ref: EntityRef, sourceMessageId: string) => void;
  onRegenerate?: (question: string) => void;
}) {
  const { listRef, bottomRef, isFollowing, jumpToLatest } = useFollowScroll(messages);

  return (
    <>
      <div ref={listRef} className="flex w-full flex-col">
        {groupIntoTurns(messages).map((turn, turnIndex) => {
          const answer = turn.answer;
          const questionText = textOf(turn.question);
          const questionServerId = turn.question?.serverId;
          // Fire-and-forget; skipped until the user message's server id is known.
          const recordFeedback = (signal: AnswerFeedbackSignal, options?: AnswerFeedbackOptions) => {
            if (!conversationId || questionServerId === undefined) return;
            void recordAnswerFeedback(conversationId, questionServerId, signal, options);
          };

          return (
            <div
              key={turn.id}
              className="flex flex-col gap-ds-6 py-ds-8 not-first:border-t not-first:border-border-subtle first:pt-0"
            >
              {turn.question ? (
                <div id={turn.question.id} className="scroll-mt-6">
                  <UserQuestion turn={turnIndex + 1}>{questionText}</UserQuestion>
                </div>
              ) : null}

              {answer ? (
                <div id={answer.id} className="scroll-mt-6">
                  <AssistantBubble metadata={turn.question?.metadata}>
                    {answer.error ? (
                      <Alert
                        variant="destructive"
                        className="max-w-[640px] border-data-negative/40 bg-data-negative/10"
                      >
                        <AlertCircle className="size-4" />
                        <AlertDescription className="text-body-md text-ink-primary">
                          {answer.error}
                        </AlertDescription>
                      </Alert>
                    ) : (
                      <>
                        {isAwaitingFirstOutput(answer) ? <ThinkingIndicator /> : null}
                        <ReasoningBlock
                          content={answer.reasoning ?? ""}
                          isStreaming={answer.isStreaming}
                        />
                        {answer.activeToolName ? (
                          <ToolCallIndicator name={answer.activeToolName} />
                        ) : null}
                        {answer.parts.map((part, index) => (
                          <MessagePartView
                            key={`${answer.id}-${index}`}
                            part={part}
                            isStreaming={answer.isStreaming}
                            openEntity={openEntity}
                            onOpenEntity={(ref) => {
                              if (!isSameEntity(openEntity, ref)) recordFeedback("widget_details_opened");
                              onOpenEntity(ref, answer.id);
                            }}
                          />
                        ))}
                        {answer.clarification ? (
                          <ClarificationNote>{answer.clarification}</ClarificationNote>
                        ) : null}
                        {!answer.isStreaming ? (
                          <AnswerActions
                            answerText={textOf(answer)}
                            onRegenerate={
                              onRegenerate && questionText
                                ? () => {
                                    recordFeedback("answer_regenerated");
                                    onRegenerate(questionText);
                                  }
                                : undefined
                            }
                            onCopied={() => recordFeedback("answer_copied")}
                            onRate={(value, comment) =>
                              recordFeedback("answer_rating", comment ? { value, comment } : { value })
                            }
                          />
                        ) : null}
                      </>
                    )}
                  </AssistantBubble>
                </div>
              ) : null}
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>
      {/* Appears once the reader scrolls up, so new content never yanks them
          back and the way down stays one click away. Zero-height and sticky:
          it floats over the thread without taking room in it. */}
      <div className="pointer-events-none sticky bottom-ds-8 z-10 flex h-0 justify-center">
        <button
          type="button"
          onClick={jumpToLatest}
          aria-label="Jump to latest"
          title="Jump to latest"
          className={cn(
            "focus-ring pressable pointer-events-auto flex size-9 -translate-y-full items-center justify-center border border-border-strong bg-surface-800 text-ink-primary shadow-md hover:bg-surface-700",
            isFollowing && "invisible opacity-0",
          )}
        >
          <ArrowDown className="size-4" aria-hidden />
        </button>
      </div>
    </>
  );
}
