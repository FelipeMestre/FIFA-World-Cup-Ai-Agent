"""Managed Postgres providers (Render, Heroku, ...) hand out `postgres://` or
`postgresql://` URLs, but the async engine needs the `+asyncpg` driver marker.
`PostgresConfig` normalizes the scheme so the env var can be wired verbatim.
"""

import pytest

from src.infra.postgres.config import PostgresConfig

ASYNC_URL = "postgresql+asyncpg://user:pw@host:5432/db"


@pytest.mark.parametrize(
    "raw_url",
    [
        "postgresql://user:pw@host:5432/db",
        "postgres://user:pw@host:5432/db",
        ASYNC_URL,
    ],
)
def test_database_url_is_normalized_to_asyncpg_scheme(raw_url: str):
    assert PostgresConfig(DATABASE_URL=raw_url).DATABASE_URL == ASYNC_URL


def test_database_url_with_other_driver_is_left_untouched():
    url = "postgresql+psycopg://user:pw@host:5432/db"
    settings = PostgresConfig(DATABASE_URL=url)
    assert url == settings.DATABASE_URL


def test_neon_libpq_ssl_params_are_translated_for_asyncpg():
    """Neon hands out libpq-style `sslmode` / `channel_binding` params, which
    asyncpg's `connect()` rejects with a TypeError; it takes `ssl` instead."""
    neon_url = (
        "postgresql://user:pw@ep-cool-name.eu-central-1.aws.neon.tech/db"
        "?sslmode=require&channel_binding=require"
    )
    settings = PostgresConfig(DATABASE_URL=neon_url)
    assert settings.DATABASE_URL == (
        "postgresql+asyncpg://user:pw@ep-cool-name.eu-central-1.aws.neon.tech/db?ssl=require"
    )


def test_asyncpg_url_with_libpq_ssl_param_is_translated_too():
    url = "postgresql+asyncpg://user:pw@host:5432/db?sslmode=require"
    assert PostgresConfig(DATABASE_URL=url).DATABASE_URL == (
        "postgresql+asyncpg://user:pw@host:5432/db?ssl=require"
    )


def test_unrelated_query_params_survive_ssl_translation():
    url = "postgresql://user:pw@host:5432/db?sslmode=verify-full&application_name=scout"
    assert PostgresConfig(DATABASE_URL=url).DATABASE_URL == (
        "postgresql+asyncpg://user:pw@host:5432/db?ssl=verify-full&application_name=scout"
    )
