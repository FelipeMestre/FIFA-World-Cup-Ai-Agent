"""The `XREAD` loop shared by both SSE endpoints (`GET /conversations/{id}/events`
and `GET /users/events`), tuned so an idle connection is cheap on Vercel:

- each blocking read waits up to 15s, so an idle connection costs one Redis
  command per 15s instead of one per second;
- every idle read sends a keep-alive comment, so a proxy in front never sees
  more than ~15s of silence and drops the connection;
- the response ends on its own after `MAX_STREAM_SECONDS`, before the
  function's 300s limit, and `EventSource` reconnects with `Last-Event-ID` --
  resuming exactly where it stopped -- instead of the invocation being killed.

A client disconnect is noticed at the next loop turn, up to one read later.
"""

import time
from collections.abc import AsyncIterator, Callable

from starlette.requests import Request

from src.infra.redis.config import redis_client

READ_BLOCK_MS = 15_000
MAX_STREAM_SECONDS = 270
KEEP_ALIVE_FRAME = ": keep-alive\n\n"

EntryToFrame = Callable[[str, dict], str]


async def sse_frames(
    request: Request, stream_key: str, cursor: str, to_frame: EntryToFrame
) -> AsyncIterator[str]:
    """Yields one SSE frame per stream entry after `cursor` (built by
    `to_frame(entry_id, fields)`), or a keep-alive for each idle read."""
    deadline = time.monotonic() + MAX_STREAM_SECONDS
    while time.monotonic() < deadline:
        if await request.is_disconnected():
            return

        response = await redis_client.xread({stream_key: cursor}, block=READ_BLOCK_MS)
        if not response:
            yield KEEP_ALIVE_FRAME
            continue

        for _stream_name, entries in response:
            for entry_id, fields in entries:
                cursor = entry_id
                yield to_frame(entry_id, fields)
