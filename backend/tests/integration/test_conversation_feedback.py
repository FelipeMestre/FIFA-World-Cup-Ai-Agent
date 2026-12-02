"""Integration tests for `POST /api/v1/conversations/{id}/messages/{message_id}/feedback`
and the Langfuse adapter that turns that feedback into a score.

Real Postgres for ownership checks; the recorder is swapped through
`app.dependency_overrides` for an in-memory fake, and the Langfuse adapter is
exercised against the real SDK with an httpx `MockTransport` capturing the
score request, so no network call is made.
"""

import json
import uuid
from collections.abc import AsyncGenerator
from typing import Any
from uuid import uuid4

import httpx
import pytest
from httpx import AsyncClient
from langfuse import Langfuse
from sqlalchemy import text

from src.api.v1.auth.services.dependencies import parse_jwt_data
from src.domain.chat.model.feedback_signal import ChatTurnFeedback, FeedbackSignal
from src.infra.langfuse.feedback import _LangfuseFeedbackRecorder, get_feedback_recorder
from src.infra.langfuse.tracing import chat_turn_trace_id
from src.infra.postgres.config import SessionFactory
from src.infra.postgres.repositories.chat_message_repository import (
    _SqlAlchemyChatMessageRepository,
)
from src.infra.postgres.repositories.conversation_repository import (
    _SqlAlchemyConversationRepository,
)
from src.main import app

_USER_ID = 990801
_OTHER_USER_ID = 990802
_HEADERS = {"Authorization": "Bearer test-token"}


class _InMemoryFeedbackRecorder:
    def __init__(self) -> None:
        self.recorded: list[ChatTurnFeedback] = []

    def record(self, feedback: ChatTurnFeedback) -> None:
        self.recorded.append(feedback)


@pytest.fixture(autouse=True)
async def _seed_users() -> AsyncGenerator[None]:
    async with SessionFactory() as session:
        for user_id in (_USER_ID, _OTHER_USER_ID):
            await session.execute(
                text(
                    'INSERT INTO "user" (id, email, name, password_hash, is_admin, created_at) '
                    "VALUES (:id, :email, :name, 'hash', false, now())"
                ),
                {
                    "id": user_id,
                    "email": f"conversation-feedback-test-{user_id}@example.test",
                    "name": f"conversation-feedback-test-{user_id}",
                },
            )
        await session.commit()
    yield
    users = {"a": _USER_ID, "b": _OTHER_USER_ID}
    async with SessionFactory() as cleanup_session:
        await cleanup_session.execute(
            text(
                "DELETE FROM chat_message WHERE conversation_id IN "
                "(SELECT id FROM conversation WHERE user_id IN (:a, :b))"
            ),
            users,
        )
        await cleanup_session.execute(
            text("DELETE FROM conversation WHERE user_id IN (:a, :b)"), users
        )
        await cleanup_session.execute(text('DELETE FROM "user" WHERE id IN (:a, :b)'), users)
        await cleanup_session.commit()


@pytest.fixture
def recorder() -> AsyncGenerator[_InMemoryFeedbackRecorder]:
    fake = _InMemoryFeedbackRecorder()

    def fake_jwt_data() -> dict[str, Any]:
        return {"sub": str(_USER_ID), "is_admin": False}

    app.dependency_overrides[parse_jwt_data] = fake_jwt_data
    app.dependency_overrides[get_feedback_recorder] = lambda: fake
    yield fake
    app.dependency_overrides.clear()


async def _conversation_with_turn(user_id: int) -> tuple[Any, int, int]:
    """A conversation holding one user message and its assistant reply."""
    async with SessionFactory() as session:
        conversation, _created = await _SqlAlchemyConversationRepository(session).get_or_create(
            uuid4(), user_id, "Feedback conversation"
        )
        messages = _SqlAlchemyChatMessageRepository(session)
        user_message = await messages.append_message(conversation.id, "user", "Who won?")
        reply = await messages.append_message(conversation.id, "assistant", "Argentina.")
        await session.commit()
        return conversation, user_message.id, reply.id


def _feedback_url(conversation_id: Any, message_id: int) -> str:
    return f"/api/v1/conversations/{conversation_id}/messages/{message_id}/feedback"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("body", "expected"),
    [
        ({"signal": "answer_rating", "value": True}, (FeedbackSignal.ANSWER_RATING, True, None)),
        (
            {"signal": "answer_rating", "value": False, "comment": "  Wrong score.  "},
            (FeedbackSignal.ANSWER_RATING, False, "Wrong score."),
        ),
        (
            {"signal": "answer_rating", "value": False, "comment": "   "},
            (FeedbackSignal.ANSWER_RATING, False, None),
        ),
        ({"signal": "answer_regenerated"}, (FeedbackSignal.ANSWER_REGENERATED, True, None)),
        (
            {"signal": "answer_copied", "value": None},
            (FeedbackSignal.ANSWER_COPIED, True, None),
        ),
        (
            {"signal": "widget_details_opened"},
            (FeedbackSignal.WIDGET_DETAILS_OPENED, True, None),
        ),
    ],
)
async def test_feedback_records_one_signal_for_the_turn(
    client: AsyncClient,
    recorder: _InMemoryFeedbackRecorder,
    body: dict[str, Any],
    expected: tuple[FeedbackSignal, bool, str | None],
) -> None:
    conversation, user_message_id, _reply_id = await _conversation_with_turn(_USER_ID)

    response = await client.post(
        _feedback_url(conversation.id, user_message_id), json=body, headers=_HEADERS
    )

    assert response.status_code == 204
    assert response.content == b""
    signal, positive, comment = expected
    assert recorder.recorded == [
        ChatTurnFeedback(
            user_message_id=user_message_id, signal=signal, positive=positive, comment=comment
        )
    ]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "body",
    [
        {"signal": "answer_rating"},
        {"signal": "answer_rating", "value": None},
        {"signal": "answer_copied", "value": True},
        {"signal": "answer_regenerated", "value": False},
        {"signal": "widget_details_opened", "comment": "nice"},
        {"signal": "answer_rating", "value": True, "comment": "x" * 1001},
        {"signal": "answer_liked"},
    ],
)
async def test_feedback_422_for_an_invalid_body(
    client: AsyncClient, recorder: _InMemoryFeedbackRecorder, body: dict[str, Any]
) -> None:
    conversation, user_message_id, _reply_id = await _conversation_with_turn(_USER_ID)

    response = await client.post(
        _feedback_url(conversation.id, user_message_id), json=body, headers=_HEADERS
    )

    assert response.status_code == 422
    assert recorder.recorded == []


@pytest.mark.asyncio
async def test_feedback_404_alike_for_foreign_mismatched_and_assistant_messages(
    client: AsyncClient, recorder: _InMemoryFeedbackRecorder
) -> None:
    mine, my_user_message_id, my_reply_id = await _conversation_with_turn(_USER_ID)
    _other, other_user_message_id, _ = await _conversation_with_turn(_USER_ID)
    theirs, their_user_message_id, _ = await _conversation_with_turn(_OTHER_USER_ID)
    body = {"signal": "answer_copied"}

    responses = [
        await client.post(
            _feedback_url(theirs.id, their_user_message_id), json=body, headers=_HEADERS
        ),
        await client.post(
            _feedback_url(mine.id, other_user_message_id), json=body, headers=_HEADERS
        ),
        await client.post(_feedback_url(mine.id, my_reply_id), json=body, headers=_HEADERS),
        await client.post(_feedback_url(uuid4(), my_user_message_id), json=body, headers=_HEADERS),
    ]

    assert [response.status_code for response in responses] == [404, 404, 404, 404]
    assert len({response.text for response in responses}) == 1
    assert recorder.recorded == []


def _capturing_langfuse(captured: list[dict]) -> Langfuse:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/public/scores":
            captured.extend(json.loads(request.content))
        return httpx.Response(207, json={"successes": [], "errors": []})

    return Langfuse(
        public_key=f"pk-lf-{uuid.uuid4()}",
        secret_key="sk-lf-test",
        base_url="http://localhost:1",
        httpx_client=httpx.Client(transport=httpx.MockTransport(handler)),
        environment="test",
    )


def test_langfuse_recorder_sends_one_boolean_score_on_the_turn_trace() -> None:
    captured: list[dict] = []
    langfuse = _capturing_langfuse(captured)
    recorder = _LangfuseFeedbackRecorder(langfuse)

    recorder.record(
        ChatTurnFeedback(
            user_message_id=17,
            signal=FeedbackSignal.ANSWER_RATING,
            positive=False,
            comment="Wrong score.",
        )
    )
    recorder.record(
        ChatTurnFeedback(user_message_id=17, signal=FeedbackSignal.ANSWER_COPIED, positive=True)
    )
    langfuse.flush()

    trace_id = chat_turn_trace_id(17)
    scores = {score["name"]: score for score in captured}
    assert set(scores) == {"answer_rating", "answer_copied"}
    for name, value, comment in [("answer_rating", 0, "Wrong score."), ("answer_copied", 1, None)]:
        score = scores[name]
        assert score["id"] == f"{name}-{trace_id}"
        assert score["traceId"] == trace_id
        assert score["dataType"] == "BOOLEAN"
        assert score["value"] == value
        assert score.get("comment") == comment
