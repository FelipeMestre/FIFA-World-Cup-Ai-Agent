"""Task-queue configuration. Reuses the existing bare `REDIS_URL` env var
already used by `infra/redis/config.py` -- no second prefix, same Redis
instance backs both the conversation cache and the ingestion job queue.

`TASK_QUEUE_BACKEND` picks who runs background jobs: `arq` (local dev and
docker-compose, an always-on worker) or `vercel` (production on Vercel, where
chat jobs go through Vercel Queues push subscribers and ingestion jobs are
refused -- see `pool.py`).
"""

from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

TaskQueueBackend = Literal["arq", "vercel"]


class TaskQueueConfig(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    REDIS_URL: str
    JOB_TIMEOUT_SECONDS: int = 1800
    TASK_QUEUE_BACKEND: TaskQueueBackend = "arq"


task_queue_settings = TaskQueueConfig()
