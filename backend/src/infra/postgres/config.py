from collections.abc import AsyncGenerator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

_ASYNCPG_SCHEME = "postgresql+asyncpg://"
_PLAIN_POSTGRES_SCHEMES = ("postgresql://", "postgres://")
# asyncpg's connect() takes `ssl` (same values as libpq's `sslmode`) and has no
# channel-binding option; passing either libpq name raises a TypeError.
_LIBPQ_TO_ASYNCPG_PARAMS = {"sslmode": "ssl"}
_LIBPQ_ONLY_PARAMS = {"channel_binding"}


def _translate_libpq_query_params(url: str) -> str:
    parts = urlsplit(url)
    if not parts.query:
        return url
    params = [
        (_LIBPQ_TO_ASYNCPG_PARAMS.get(key, key), value)
        for key, value in parse_qsl(parts.query, keep_blank_values=True)
        if key not in _LIBPQ_ONLY_PARAMS
    ]
    return urlunsplit(parts._replace(query=urlencode(params)))


class PostgresConfig(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    DATABASE_URL: str

    @field_validator("DATABASE_URL")
    @classmethod
    def _use_asyncpg_driver(cls, url: str) -> str:
        """Managed Postgres providers hand out `postgres://` / `postgresql://`
        URLs with libpq query params (Neon adds `sslmode` and
        `channel_binding`); the async engine (and Alembic's async env) needs
        `+asyncpg` and asyncpg's own param names."""
        for plain_scheme in _PLAIN_POSTGRES_SCHEMES:
            if url.startswith(plain_scheme):
                url = _ASYNCPG_SCHEME + url[len(plain_scheme) :]
                break
        if url.startswith(_ASYNCPG_SCHEME):
            return _translate_libpq_query_params(url)
        return url


postgres_settings = PostgresConfig()

engine = create_async_engine(postgres_settings.DATABASE_URL, pool_pre_ping=True)
SessionFactory = async_sessionmaker(engine, expire_on_commit=False)


async def get_db() -> AsyncGenerator[AsyncSession]:
    async with SessionFactory() as session:
        yield session
