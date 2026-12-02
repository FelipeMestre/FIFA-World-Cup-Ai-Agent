"""Vercel Queues transport for the chat background jobs.

On Vercel there is no always-on Arq worker: it would poll Redis every 0.5s
(~5M commands a month on an idle app) and keep an instance running 24/7. With
`TASK_QUEUE_BACKEND=vercel`, `pool.py` publishes chat jobs here instead, and
Vercel pushes each message to the `@subscribe` handlers in
`vercel_subscribers.py`, which run the same task functions as the worker.

Each payload is the task's keyword arguments, JSON-encoded by the SDK.
"""

from vercel.queue import QueueClient

CHAT_REPLY_TOPIC = "chat-reply"
CATEGORIZE_CONVERSATION_TOPIC = "categorize-conversation"

_client: QueueClient | None = None


def get_queue_client() -> QueueClient:
    # On Vercel the SDK authenticates with the deployment's OIDC token.
    global _client
    if _client is None:
        _client = QueueClient()
    return _client


def use_queue_client_for_testing(client: QueueClient | None) -> None:
    """Test-only: routes publishes to the SDK's embedded queue service (or back
    to the default client with `None`). Nothing in the running app calls this."""
    global _client
    _client = client


async def publish_job(topic: str, payload: dict[str, object]) -> None:
    await get_queue_client().send(topic, payload)
