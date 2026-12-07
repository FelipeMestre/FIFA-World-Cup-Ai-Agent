"""Guest mode: a visitor gets a guest session without logging in, and guests
spend LLM budget only within daily quotas (per guest and across all guests).
Real Postgres and Redis, real tokens from the endpoint -- no auth overrides
except for the one non-guest user.
"""

from collections.abc import AsyncGenerator
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import jwt
import pytest
from httpx import AsyncClient
from sqlalchemy import text

from src.api.v1.auth.services.dependencies import parse_jwt_data
from src.domain.auth.config import auth_settings, guest_settings
from src.infra.postgres.config import SessionFactory
from src.infra.redis.config import redis_client
from src.main import app

_GUEST_EMAILS = "guest-%@guest.example.com"
_MEMBER_USER_ID = 990611


async def _delete_guests_and_member() -> None:
    owned = (
        'SELECT id FROM conversation WHERE user_id IN (SELECT id FROM "user" '
        "WHERE email LIKE :guests OR id = :member)"
    )
    params = {"guests": _GUEST_EMAILS, "member": _MEMBER_USER_ID}
    async with SessionFactory() as session:
        await session.execute(
            text(
                "DELETE FROM chat_message_widget WHERE message_id IN "
                f"(SELECT id FROM chat_message WHERE conversation_id IN ({owned}))"
            ),
            params,
        )
        for table in ("chat_turn_failure", "chat_message"):
            await session.execute(
                text(f"DELETE FROM {table} WHERE conversation_id IN ({owned})"), params
            )
        await session.execute(
            text(
                'DELETE FROM conversation WHERE user_id IN (SELECT id FROM "user" '
                "WHERE email LIKE :guests OR id = :member)"
            ),
            params,
        )
        await session.execute(
            text('DELETE FROM "user" WHERE email LIKE :guests OR id = :member'), params
        )
        await session.commit()


async def _delete_quota_counters() -> None:
    keys = await redis_client.keys("guest:*")
    if keys:
        await redis_client.delete(*keys)


@pytest.fixture(autouse=True)
async def _clean_state() -> AsyncGenerator[None]:
    await _delete_quota_counters()
    await _delete_guests_and_member()
    yield
    app.dependency_overrides.clear()
    await _delete_quota_counters()
    await _delete_guests_and_member()


async def _start_guest_session(client: AsyncClient) -> str:
    response = await client.post("/api/v1/auth/guest")
    assert response.status_code == 200, response.text
    return response.json()["access_token"]


async def _send(client: AsyncClient, token: str | None = None) -> tuple[int, str, str]:
    conversation_id = str(uuid4())
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    response = await client.post(
        f"/api/v1/conversations/{conversation_id}/messages",
        json={"content": "Who won group A?"},
        headers=headers,
    )
    return response.status_code, response.json().get("detail", ""), conversation_id


async def _persisted_messages(conversation_id: str) -> int:
    async with SessionFactory() as session:
        result = await session.execute(
            text("SELECT count(*) FROM chat_message WHERE conversation_id = :id"),
            {"id": conversation_id},
        )
        return result.scalar_one()


async def test_guest_session_creates_a_guest_user_with_a_long_lived_token(
    client: AsyncClient,
) -> None:
    response = await client.post("/api/v1/auth/guest")

    assert response.status_code == 200
    body = response.json()
    claims = jwt.decode(body["access_token"], auth_settings.SECRET, algorithms=[auth_settings.ALG])
    assert claims["is_guest"] is True
    assert claims["is_admin"] is False
    expected_exp = datetime.now(UTC) + timedelta(days=guest_settings.SESSION_DAYS)
    assert abs(claims["exp"] - expected_exp.timestamp()) < 60
    assert body["expires_in_minutes"] == guest_settings.SESSION_DAYS * 24 * 60

    me = await client.get(
        "/api/v1/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"}
    )
    assert me.status_code == 200
    assert me.json()["name"] == "Guest"
    assert me.json()["is_admin"] is False
    assert me.json()["is_guest"] is True


async def test_each_guest_session_is_a_separate_user(client: AsyncClient) -> None:
    first = jwt.decode(await _start_guest_session(client), options={"verify_signature": False})
    second = jwt.decode(await _start_guest_session(client), options={"verify_signature": False})

    assert first["sub"] != second["sub"]


async def test_new_guest_sessions_stop_at_the_global_daily_cap(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(guest_settings, "GLOBAL_DAILY_SESSION_LIMIT", 1)
    await _start_guest_session(client)

    response = await client.post("/api/v1/auth/guest")

    assert response.status_code == 429
    assert "guest" in response.json()["detail"].lower()


async def test_a_guest_stops_at_the_per_guest_daily_message_limit(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(guest_settings, "DAILY_MESSAGE_LIMIT", 1)
    token = await _start_guest_session(client)

    first_status, _, _ = await _send(client, token)
    second_status, detail, refused_conversation = await _send(client, token)

    assert first_status == 202
    assert second_status == 429
    assert "daily limit" in detail.lower()
    assert await _persisted_messages(refused_conversation) == 0


async def test_guests_stop_at_the_global_daily_message_limit(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(guest_settings, "GLOBAL_DAILY_MESSAGE_LIMIT", 1)
    first_guest = await _start_guest_session(client)
    second_guest = await _start_guest_session(client)

    first_status, _, _ = await _send(client, first_guest)
    second_status, detail, _ = await _send(client, second_guest)

    assert first_status == 202
    assert second_status == 429
    assert "daily limit" in detail.lower()


async def test_non_guest_users_have_no_message_limit(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(guest_settings, "DAILY_MESSAGE_LIMIT", 0)
    monkeypatch.setattr(guest_settings, "GLOBAL_DAILY_MESSAGE_LIMIT", 0)
    async with SessionFactory() as session:
        await session.execute(
            text(
                'INSERT INTO "user" (id, email, name, password_hash, is_admin, created_at) '
                "VALUES (:id, 'member-guest-test@example.com', 'Member', 'hash', false, now())"
            ),
            {"id": _MEMBER_USER_ID},
        )
        await session.commit()

    async def _member_token_data() -> dict:
        return {"sub": str(_MEMBER_USER_ID), "is_admin": False}

    app.dependency_overrides[parse_jwt_data] = _member_token_data

    status_code, _, _ = await _send(client)

    assert status_code == 202
