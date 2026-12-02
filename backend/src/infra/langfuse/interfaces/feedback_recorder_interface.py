from typing import Protocol

from src.domain.chat.model.feedback_signal import ChatTurnFeedback


class FeedbackRecorderInterface(Protocol):
    def record(self, feedback: ChatTurnFeedback) -> None: ...
