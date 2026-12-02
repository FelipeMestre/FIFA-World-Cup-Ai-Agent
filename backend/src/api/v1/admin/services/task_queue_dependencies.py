"""Ingestion jobs need the Arq worker: they outlast a 300s Vercel Function and
their uploads exceed its 4.5 MB request body. With `TASK_QUEUE_BACKEND=vercel`
their endpoints refuse up front, before an `ingestion_job` row is created.
"""

from fastapi import HTTPException, status

from src.infra.task_queue.config import task_queue_settings

ARQ_WORKER_UNAVAILABLE_DETAIL = (
    "Ingestion jobs need the Arq worker, which this deployment does not run. "
    "Run them from a local backend pointed at this database."
)


async def require_arq_worker() -> None:
    if task_queue_settings.TASK_QUEUE_BACKEND != "arq":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=ARQ_WORKER_UNAVAILABLE_DETAIL,
        )


ARQ_WORKER_UNAVAILABLE_RESPONSES: dict[int | str, dict[str, str]] = {
    status.HTTP_503_SERVICE_UNAVAILABLE: {
        "description": "This deployment runs no Arq worker (TASK_QUEUE_BACKEND=vercel)"
    }
}
