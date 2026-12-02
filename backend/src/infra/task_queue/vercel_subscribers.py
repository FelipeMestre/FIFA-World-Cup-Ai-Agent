"""Vercel Queues push subscribers: the serverless stand-in for the Arq worker.

Registered in `pyproject.toml` under `[[tool.vercel.subscribers]]`. At build
time Vercel imports this module and compiles each `@subscribe` handler into a
private queue-triggered function, invoked only when a message arrives -- no
polling, nothing running while the app is idle.

Each handler runs the same task function the Arq worker runs, with an empty
`ctx` (no task reads it), then flushes Langfuse: the Arq worker does that once
in `on_shutdown`, but a serverless instance gets no shutdown hook.

One delivery attempt, matching Arq: the tasks publish their own failure
events, and a redelivered chat reply would answer the same message twice.
"""

import anyio
from vercel.queue import Message, subscribe

from src.infra.langfuse.client import flush_langfuse
from src.infra.task_queue.chat_tasks import categorize_conversation_task, generate_chat_reply_task
from src.infra.task_queue.vercel_queue import CATEGORIZE_CONVERSATION_TOPIC, CHAT_REPLY_TOPIC


@subscribe(topic=CHAT_REPLY_TOPIC, max_attempts=1)
async def handle_chat_reply(message: Message[dict[str, object]]) -> None:
    try:
        await generate_chat_reply_task({}, **message.payload)
    finally:
        await anyio.to_thread.run_sync(flush_langfuse)


@subscribe(topic=CATEGORIZE_CONVERSATION_TOPIC, max_attempts=1)
async def handle_categorize_conversation(message: Message[dict[str, object]]) -> None:
    try:
        await categorize_conversation_task({}, **message.payload)
    finally:
        await anyio.to_thread.run_sync(flush_langfuse)
