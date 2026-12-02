import { fetchJson } from "@/lib/api/client";

/** User-feedback signals the backend records as Langfuse scores on the turn's trace. */
export type AnswerFeedbackSignal =
  | "answer_rating"
  | "answer_regenerated"
  | "answer_copied"
  | "widget_details_opened";

export interface AnswerFeedbackOptions {
  /** Required for `answer_rating`: true = thumbs up. */
  value?: boolean;
  /** Only for `answer_rating`; the backend caps it at 1000 chars. */
  comment?: string;
}

/**
 * `POST /conversations/{id}/messages/{messageId}/feedback` via our proxy.
 * `messageId` is the persisted id of the turn's USER message. Fire-and-forget:
 * never rejects, so feedback can never break the chat UI.
 */
export async function recordAnswerFeedback(
  conversationId: string,
  messageId: number,
  signal: AnswerFeedbackSignal,
  { value, comment }: AnswerFeedbackOptions = {},
): Promise<void> {
  try {
    await fetchJson<null>(
      `/api/conversations/${conversationId}/messages/${messageId}/feedback`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signal, value: value ?? null, comment: comment ?? null }),
      },
    );
  } catch (error) {
    console.warn("Could not record answer feedback", error);
  }
}
