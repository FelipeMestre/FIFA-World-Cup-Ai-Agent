from datetime import UTC, datetime
from typing import Annotated

from fastapi import Depends
from redis.asyncio import Redis

from src.infra.redis.config import get_redis
from src.infra.redis.interfaces.daily_counter_repository_interface import (
    DailyCounterRepositoryInterface,
)

# Long enough to outlive the day the key belongs to, short enough to clean itself up.
_COUNTER_TTL_SECONDS = 2 * 24 * 60 * 60


class _RedisDailyCounterRepository:
    def __init__(self, redis_client: Redis) -> None:
        self._redis = redis_client

    async def increment(self, counter_name: str) -> int:
        key = f"{counter_name}:{datetime.now(UTC).date().isoformat()}"
        count = await self._redis.incr(key)
        if count == 1:
            await self._redis.expire(key, _COUNTER_TTL_SECONDS)
        return count


def get_daily_counter_repository(
    redis_client: Annotated[Redis, Depends(get_redis)],
) -> DailyCounterRepositoryInterface:
    return _RedisDailyCounterRepository(redis_client)
