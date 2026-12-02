from dataclasses import dataclass
from enum import StrEnum


class FeedbackSignal(StrEnum):
    """What the user did with an assistant answer. `ANSWER_RATING` is an
    explicit thumbs up/down; the others are implicit signals that only ever
    happen (there is no negative "not copied")."""

    ANSWER_RATING = "answer_rating"
    ANSWER_REGENERATED = "answer_regenerated"
    ANSWER_COPIED = "answer_copied"
    WIDGET_DETAILS_OPENED = "widget_details_opened"


@dataclass(frozen=True, slots=True)
class ChatTurnFeedback:
    """One feedback signal on the chat turn started by `user_message_id`."""

    user_message_id: int
    signal: FeedbackSignal
    positive: bool
    comment: str | None = None
