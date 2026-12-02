from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status

from src.api.v1.auth.services.dependencies import JwtDataDep
from src.api.v1.chat.dtos.feedback_dtos import ChatTurnFeedbackRequest
from src.domain.chat.model.feedback_signal import ChatTurnFeedback
from src.infra.langfuse.feedback import get_feedback_recorder
from src.infra.langfuse.interfaces.feedback_recorder_interface import FeedbackRecorderInterface
from src.infra.postgres.interfaces.chat_message_repository_interface import (
    ChatMessageRepositoryInterface,
)
from src.infra.postgres.repositories.chat_message_repository import get_chat_message_repository

router = APIRouter(prefix="/conversations", tags=["conversations"])

ChatMessageRepositoryDep = Annotated[
    ChatMessageRepositoryInterface, Depends(get_chat_message_repository)
]
FeedbackRecorderDep = Annotated[FeedbackRecorderInterface, Depends(get_feedback_recorder)]


@router.post(
    "/{conversation_id}/messages/{message_id}/feedback",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Record user feedback on an answer",
    description="Records one feedback signal (thumbs up/down with an optional comment, "
    "regenerate, copy, widget details opened) as a Langfuse score on the trace of the turn "
    "started by user message `message_id`. Repeating a signal updates its score. Returns 404 "
    "alike for a missing or foreign conversation, a message of another conversation and an "
    "assistant message -- existence is never leaked.",
    responses={status.HTTP_404_NOT_FOUND: {"description": "Message not found"}},
)
async def record_turn_feedback(
    conversation_id: UUID,
    message_id: int,
    payload: ChatTurnFeedbackRequest,
    chat_message_repo: ChatMessageRepositoryDep,
    feedback_recorder: FeedbackRecorderDep,
    jwt_data: JwtDataDep,
) -> Response:
    user_id = int(jwt_data["sub"])
    if not await chat_message_repo.is_owned_user_message(message_id, conversation_id, user_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found")

    feedback_recorder.record(
        ChatTurnFeedback(
            user_message_id=message_id,
            signal=payload.signal,
            # Only a rating carries a value; every other signal is positive by nature.
            positive=payload.value is not False,
            comment=payload.comment,
        )
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
