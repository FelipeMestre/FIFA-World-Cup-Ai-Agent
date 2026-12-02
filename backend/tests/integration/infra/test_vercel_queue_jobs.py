"""With `TASK_QUEUE_BACKEND=vercel`, chat jobs travel through Vercel Queues
instead of Arq: `pool.py` publishes them, Vercel pushes each message to the
`@subscribe` handlers in `vercel_subscribers.py`, and those run the same task
functions the Arq worker runs.

The SDK's embedded queue service stands in for the hosted one -- same client,
same push dispatch to in-process subscribers -- so these tests drive the real
path end to end against real Postgres and Redis. OpenRouter is the only
substitution, exactly as in the task tests next door.
"""

import json
from collections.abc import AsyncGenerator, AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from uuid import UUID, uuid4

import anyio
import pytest
from sqlalchemy import text
from vercel.queue.embedded import embedded_queue_service

import src.infra.task_queue.vercel_subscribers  # noqa: F401 -- registers the @subscribe handlers
from src.infra.openrouter.schemas import ChatCompletionChunk
from src.infra.postgres.config import SessionFactory
from src.infra.postgres.repositories.chat_message_repository import (
    _SqlAlchemyChatMessageRepository,
)
from src.infra.postgres.repositories.conversation_repository import (
    _SqlAlchemyConversationRepository,
)
from src.infra.redis.config import redis_client
from src.infra.task_queue import vercel_queue
from src.infra.task_queue.chat_streams import turn_stream_key, user_events_key
from src.infra.task_queue.config import task_queue_settings
from src.infra.task_queue.pool import (
    ArqWorkerUnavailableError,
    enqueue_categorize_conversation,
    enqueue_chat_reply,
    get_arq_pool,
)

_USER_ID = 990841
_REPLY_CONTENT = "Mexico tops the group."
_DELIVERY_TIMEOUT_SECONDS = 5


class _FakeOpenRouterClient:
    def __init__(self, content: str) -> None:
        self._content = content

    async def create_chat_completion(
        self, messages: list[dict], tools: list[dict] | None = None
    ) -> AsyncIterator[ChatCompletionChunk]:
        yield ChatCompletionChunk(delta_content=self._content)
        yield ChatCompletionChunk(
            finish_reason="stop", model="anthropic/claude-haiku-5.5", tool_calls=[]
        )


@pytest.fixture(autouse=True)
def _vercel_task_queue(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(task_queue_settings, "TASK_QUEUE_BACKEND", "vercel")


@asynccontextmanager
async def _jobs_routed_to_embedded_queue() -> AsyncIterator[None]:
    # A context manager inside each test, not a fixture: the embedded service
    # holds an anyio cancel scope that must exit in the task that entered it.
    async with embedded_queue_service() as service:
        vercel_queue.use_queue_client_for_testing(service.get_async_client())
        try:
            yield
        finally:
            vercel_queue.use_queue_client_for_testing(None)


@pytest.fixture(autouse=True)
async def _seed_user_and_cleanup() -> AsyncGenerator[None]:
    async with SessionFactory() as session:
        await session.execute(
            text(
                'INSERT INTO "user" (id, email, name, password_hash, is_admin, created_at) '
                "VALUES (:id, :email, :name, 'hash', false, now())"
            ),
            {
                "id": _USER_ID,
                "email": f"vercel-queue-test-{_USER_ID}@example.test",
                "name": f"vercel-queue-test-{_USER_ID}",
            },
        )
        await session.commit()
    yield
    owned_conversations = "(SELECT id FROM conversation WHERE user_id = :uid)"
    async with SessionFactory() as session:
        await session.execute(
            text(
                "DELETE FROM chat_message_widget WHERE message_id IN "
                f"(SELECT id FROM chat_message WHERE conversation_id IN {owned_conversations})"
            ),
            {"uid": _USER_ID},
        )
        for table in ("chat_turn_failure", "chat_message"):
            await session.execute(
                text(f"DELETE FROM {table} WHERE conversation_id IN {owned_conversations}"),
                {"uid": _USER_ID},
            )
        await session.execute(
            text("DELETE FROM conversation WHERE user_id = :uid"), {"uid": _USER_ID}
        )
        await session.execute(text('DELETE FROM "user" WHERE id = :uid'), {"uid": _USER_ID})
        await session.commit()
    await redis_client.delete(user_events_key(_USER_ID))


async def _create_conversation() -> str:
    async with SessionFactory() as session:
        conversation, _created = await _SqlAlchemyConversationRepository(session).get_or_create(
            uuid4(), _USER_ID, "Vercel queue test conversation"
        )
        await session.commit()
        return str(conversation.id)


async def _wait_until(condition: Callable[[], Awaitable[bool]]) -> None:
    with anyio.fail_after(_DELIVERY_TIMEOUT_SECONDS):
        while not await condition():
            await anyio.sleep(0.05)


async def test_chat_reply_runs_through_vercel_queue(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        "src.infra.task_queue.chat_tasks.get_openrouter_client",
        lambda: _FakeOpenRouterClient(_REPLY_CONTENT),
    )
    conversation_id = await _create_conversation()
    async with SessionFactory() as session:
        user_message = await _SqlAlchemyChatMessageRepository(session).append_message(
            UUID(conversation_id), role="user", content="Who leads group A?"
        )
        await session.commit()

    async def reply_persisted() -> bool:
        async with SessionFactory() as session:
            messages = await _SqlAlchemyChatMessageRepository(session).list_for_conversation(
                UUID(conversation_id), _USER_ID
            )
        return [(m.role, m.content) for m in messages] == [
            ("user", "Who leads group A?"),
            ("assistant", _REPLY_CONTENT),
        ]

    async with _jobs_routed_to_embedded_queue():
        await enqueue_chat_reply(
            conversation_id, _USER_ID, "Who leads group A?", user_message.id, {"match_id": None}
        )
        await _wait_until(reply_persisted)

    stream = await redis_client.xrange(turn_stream_key(conversation_id))
    assert stream[-1][1]["event_type"] == "MessageDoneEvent"
    await redis_client.delete(turn_stream_key(conversation_id))


async def test_categorize_conversation_runs_through_vercel_queue(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        "src.infra.task_queue.chat_tasks.get_openrouter_client",
        lambda: _FakeOpenRouterClient(json.dumps({"title": "Group A standings", "icon": "team"})),
    )
    conversation_id = await _create_conversation()

    async def categorized() -> bool:
        async with SessionFactory() as session:
            conversation = await _SqlAlchemyConversationRepository(session).get_owned(
                UUID(conversation_id), _USER_ID
            )
        return conversation.title == "Group A standings" and conversation.icon == "team"

    async with _jobs_routed_to_embedded_queue():
        await enqueue_categorize_conversation(conversation_id, _USER_ID, "Who leads group A?")
        await _wait_until(categorized)


async def test_arq_pool_is_refused_so_no_job_is_silently_dropped() -> None:
    with pytest.raises(ArqWorkerUnavailableError):
        await get_arq_pool()
