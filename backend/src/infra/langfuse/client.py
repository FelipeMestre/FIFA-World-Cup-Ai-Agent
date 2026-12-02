from functools import cache

from langfuse import Langfuse

from src.config import app_settings
from src.infra.langfuse.config import langfuse_settings


@cache
def get_langfuse() -> Langfuse:
    """Process-wide Langfuse client, built from `LangfuseConfig` instead of the
    SDK's own env lookup: the `.env` file is read by pydantic-settings and is
    never exported to `os.environ`."""
    return Langfuse(
        public_key=langfuse_settings.PUBLIC_KEY,
        secret_key=langfuse_settings.SECRET_KEY,
        base_url=langfuse_settings.BASE_URL,
        tracing_enabled=langfuse_settings.tracing_enabled,
        environment=app_settings.ENVIRONMENT,
    )


def shutdown_langfuse() -> None:
    """Flush buffered observations before the process exits."""
    if get_langfuse.cache_info().currsize:
        get_langfuse().shutdown()


def flush_langfuse() -> None:
    """Send buffered observations now, without shutting the client down. For
    serverless handlers (Vercel Queues subscribers), which get no shutdown
    hook: the instance can be frozen as soon as the handler returns."""
    if get_langfuse.cache_info().currsize:
        get_langfuse().flush()
