"""Records user feedback on a chat turn as a Langfuse score on that turn's trace."""

from langfuse import Langfuse

from src.domain.chat.model.feedback_signal import ChatTurnFeedback
from src.infra.langfuse.client import get_langfuse
from src.infra.langfuse.interfaces.feedback_recorder_interface import FeedbackRecorderInterface
from src.infra.langfuse.tracing import chat_turn_trace_id


class _LangfuseFeedbackRecorder:
    def __init__(self, langfuse: Langfuse) -> None:
        self._langfuse = langfuse

    def record(self, feedback: ChatTurnFeedback) -> None:
        """Queues the score; the SDK sends it in the background (non-blocking).
        The stable `score_id` makes a repeated action update the score instead
        of adding a duplicate."""
        trace_id = chat_turn_trace_id(feedback.user_message_id)
        self._langfuse.create_score(
            name=feedback.signal.value,
            value=1 if feedback.positive else 0,
            trace_id=trace_id,
            score_id=f"{feedback.signal.value}-{trace_id}",
            data_type="BOOLEAN",
            comment=feedback.comment,
        )


def get_feedback_recorder() -> FeedbackRecorderInterface:
    return _LangfuseFeedbackRecorder(get_langfuse())
