"""With `TASK_QUEUE_BACKEND=vercel` there is no Arq worker: ingestion jobs fit
neither a 300s Vercel Function nor its 4.5 MB request body, so they run from a
local backend + worker pointed at the production database instead. Their
endpoints must refuse up front -- before an `ingestion_job` row exists --
rather than enqueue work nobody will ever consume.
"""

from collections.abc import AsyncGenerator

import pytest
from httpx import AsyncClient
from sqlalchemy import text

from src.api.v1.auth.services.dependencies import parse_jwt_data
from src.infra.postgres.config import SessionFactory
from src.infra.task_queue.config import task_queue_settings
from src.main import app

_ADMIN_USER_ID = 990231


async def _admin_token_data() -> dict:
    return {"sub": str(_ADMIN_USER_ID), "is_admin": True}


@pytest.fixture(autouse=True)
def _vercel_task_queue(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(task_queue_settings, "TASK_QUEUE_BACKEND", "vercel")


@pytest.fixture(autouse=True)
async def _seed_admin() -> AsyncGenerator[None]:
    async with SessionFactory() as session:
        await session.execute(
            text(
                'INSERT INTO "user" (id, email, name, password_hash, is_admin, created_at) '
                "VALUES (:id, :email, 'vercel-admin', 'hash', true, now())"
            ),
            {"id": _ADMIN_USER_ID, "email": "admin-vercel-refusal-test@example.test"},
        )
        await session.commit()
    yield
    app.dependency_overrides.clear()
    async with SessionFactory() as session:
        await session.execute(
            text("DELETE FROM ingestion_job WHERE requested_by_user_id = :id"),
            {"id": _ADMIN_USER_ID},
        )
        await session.execute(text('DELETE FROM "user" WHERE id = :id'), {"id": _ADMIN_USER_ID})
        await session.commit()


async def _ingestion_jobs_created() -> int:
    async with SessionFactory() as session:
        result = await session.execute(
            text("SELECT count(*) FROM ingestion_job WHERE requested_by_user_id = :id"),
            {"id": _ADMIN_USER_ID},
        )
        return result.scalar_one()


@pytest.mark.parametrize(
    ("path", "request_kwargs"),
    [
        (
            "/api/v1/admin/ingestion/synthetic-upload",
            {
                "data": {"table_name": "team"},
                "files": {"file": ("team.csv", b"a,b\n1,2\n", "text/csv")},
            },
        ),
        (
            "/api/v1/admin/ingestion/bulk-synthetic-upload",
            {"files": [("files", ("team.csv", b"a,b\n1,2\n", "text/csv"))]},
        ),
        ("/api/v1/admin/ingestion/transfermarkt-sync", {}),
        ("/api/v1/admin/identity-links/rematch", {"json": {"confirm": True}}),
    ],
    ids=["synthetic-upload", "bulk-synthetic-upload", "transfermarkt-sync", "rematch"],
)
async def test_ingestion_endpoint_is_refused_without_creating_a_job(
    client: AsyncClient, path: str, request_kwargs: dict
) -> None:
    app.dependency_overrides[parse_jwt_data] = _admin_token_data

    response = await client.post(path, **request_kwargs)

    assert response.status_code == 503
    assert "local backend" in response.json()["detail"]
    assert await _ingestion_jobs_created() == 0
