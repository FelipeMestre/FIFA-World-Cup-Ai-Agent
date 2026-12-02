"""Vercel Queues push subscribers: the serverless stand-in for the Arq worker.

Registered in `pyproject.toml` under `[[tool.vercel.subscribers]]`. At build
time Vercel imports this module and compiles each `@subscribe` handler into a
private queue-triggered function, invoked only when a message arrives -- no
polling, nothing running while the app is idle.

Each handler runs the same task function the Arq worker runs, with an empty
`ctx` (no task reads it). One delivery attempt, matching Arq: the tasks publish
their own failure events, and a redelivered chat reply would answer the same
message twice.
"""

from vercel.queue import Message, subscribe

from src.infra.task_queue.chat_tasks import categorize_conversation_task, generate_chat_reply_task
from src.infra.task_queue.vercel_queue import CATEGORIZE_CONVERSATION_TOPIC, CHAT_REPLY_TOPIC


@subscribe(topic=CHAT_REPLY_TOPIC, max_attempts=1)
async def handle_chat_reply(message: Message[dict[str, object]]) -> None:
    await generate_chat_reply_task({}, **message.payload)


@subscribe(topic=CATEGORIZE_CONVERSATION_TOPIC, max_attempts=1)
async def handle_categorize_conversation(message: Message[dict[str, object]]) -> None:
    await categorize_conversation_task({}, **message.payload)
