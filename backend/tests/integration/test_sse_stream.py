"""The shared `XREAD` loop behind both SSE endpoints, tuned for Vercel
Functions: an idle connection costs one Redis command per blocking read (not
one per second), every idle read still sends a keep-alive, and the response
ends on its own before the platform's duration limit so `EventSource`
reconnects with `Last-Event-ID` instead of the invocation being killed.

Runs against real Redis; the request is a minimal stand-in exposing only
`is_disconnected()`, the one thing the loop asks of it.
"""

import asyncio
import json
from collections.abc import AsyncGenerator
from uuid import uuid4

import pytest

from src.api.v1.chat.services import sse_stream
from src.infra.redis.config import redis_client

_VERCEL_HOBBY_MAX_DURATION_SECONDS = 300


class _ConnectedRequest:
    async def is_disconnected(self) -> bool:
        return False


def _frame(entry_id: str, fields: dict) -> str:
    return f"id: {entry_id}\ndata: {fields['payload']}\n\n"


@pytest.fixture
async def stream_key() -> AsyncGenerator[str]:
    key = f"test:sse-stream:{uuid4()}"
    yield key
    await redis_client.delete(key)


def test_a_full_blocking_read_still_ends_inside_the_vercel_duration_limit() -> None:
    worst_case_seconds = sse_stream.MAX_STREAM_SECONDS + sse_stream.READ_BLOCK_MS / 1000
    assert worst_case_seconds < _VERCEL_HOBBY_MAX_DURATION_SECONDS
    assert sse_stream.READ_BLOCK_MS >= 15_000


async def test_stream_opens_with_its_starting_cursor(stream_key: str) -> None:
    """Even a stream that never delivers an entry gives the client an id to
    resume from, so a reconnect (the tab coming back from hidden, or the
    270s rollover) does not restart at the tail and skip what happened in
    between."""
    frames = sse_stream.sse_frames(_ConnectedRequest(), stream_key, "1712-3", _frame)

    first = await asyncio.wait_for(anext(frames), timeout=2)
    await frames.aclose()

    assert first == "id: 1712-3\nevent: cursor\ndata: {}\n\n"


def test_a_non_concrete_starting_cursor_is_refused(stream_key: str) -> None:
    with pytest.raises(ValueError):
        sse_stream.sse_frames(_ConnectedRequest(), stream_key, "$", _frame)


async def test_every_idle_read_sends_a_keep_alive(
    monkeypatch: pytest.MonkeyPatch, stream_key: str
) -> None:
    monkeypatch.setattr(sse_stream, "READ_BLOCK_MS", 10)
    frames = sse_stream.sse_frames(_ConnectedRequest(), stream_key, "0-0", _frame)
    await asyncio.wait_for(anext(frames), timeout=2)  # the opening cursor frame

    first = await asyncio.wait_for(anext(frames), timeout=2)
    second = await asyncio.wait_for(anext(frames), timeout=2)
    await frames.aclose()

    assert first == second == sse_stream.KEEP_ALIVE_FRAME


async def test_entries_are_framed_in_order_from_the_cursor(stream_key: str) -> None:
    first_id = await redis_client.xadd(stream_key, {"payload": json.dumps("one")})
    second_id = await redis_client.xadd(stream_key, {"payload": json.dumps("two")})
    frames = sse_stream.sse_frames(_ConnectedRequest(), stream_key, "0-0", _frame)

    received = [await asyncio.wait_for(anext(frames), timeout=2) for _ in range(3)]
    await frames.aclose()

    assert received == [
        "id: 0-0\nevent: cursor\ndata: {}\n\n",
        f'id: {first_id}\ndata: "one"\n\n',
        f'id: {second_id}\ndata: "two"\n\n',
    ]


async def test_stream_ends_once_its_lifetime_is_spent(
    monkeypatch: pytest.MonkeyPatch, stream_key: str
) -> None:
    monkeypatch.setattr(sse_stream, "READ_BLOCK_MS", 10)
    monkeypatch.setattr(sse_stream, "MAX_STREAM_SECONDS", 0.05)

    async def drain() -> list[str]:
        return [
            frame
            async for frame in sse_stream.sse_frames(_ConnectedRequest(), stream_key, "0-0", _frame)
        ]

    frames = await asyncio.wait_for(drain(), timeout=2)

    assert frames[0].startswith("id: 0-0\nevent: cursor")
    assert frames[1:] and set(frames[1:]) == {sse_stream.KEEP_ALIVE_FRAME}
