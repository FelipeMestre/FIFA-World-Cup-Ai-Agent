from typing import Self

from pydantic import BaseModel, Field, field_validator, model_validator

from src.domain.chat.model.feedback_signal import FeedbackSignal


class ChatTurnFeedbackRequest(BaseModel):
    """Body of `POST /conversations/{id}/messages/{message_id}/feedback`.
    `value` (true = thumbs up) and `comment` belong to `answer_rating` only;
    the other signals carry neither."""

    signal: FeedbackSignal
    value: bool | None = None
    comment: str | None = Field(default=None, max_length=1000)

    @field_validator("comment")
    @classmethod
    def _strip_blank_to_none(cls, comment: str | None) -> str | None:
        return (comment or "").strip() or None

    @model_validator(mode="after")
    def _value_and_comment_only_for_rating(self) -> Self:
        if self.signal is FeedbackSignal.ANSWER_RATING:
            if self.value is None:
                raise ValueError("value is required for answer_rating")
        elif self.value is not None or self.comment is not None:
            raise ValueError(f"value and comment are not allowed for {self.signal.value}")
        return self
