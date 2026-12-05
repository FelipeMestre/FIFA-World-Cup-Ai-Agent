from src.domain.auth.config import guest_settings
from src.domain.auth.exceptions.auth_exceptions import GuestQuotaExceeded
from src.infra.redis.interfaces.daily_counter_repository_interface import (
    DailyCounterRepositoryInterface,
)

_SESSIONS_COUNTER = "guest:sessions"
_MESSAGES_COUNTER = "guest:messages"


class GuestQuotaService:
    """Caps what guest mode can cost per UTC day: new guest sessions overall,
    and messages per guest and across all guests. Each check counts the
    attempt, so a refused request still uses one unit."""

    def __init__(self, counters: DailyCounterRepositoryInterface) -> None:
        self._counters = counters

    async def admit_new_session(self) -> None:
        if await self._counters.increment(_SESSIONS_COUNTER) > (
            guest_settings.GLOBAL_DAILY_SESSION_LIMIT
        ):
            raise GuestQuotaExceeded("Guest access is full for today. Please come back tomorrow.")

    async def admit_message(self, user_id: int) -> None:
        if await self._counters.increment(f"{_MESSAGES_COUNTER}:user:{user_id}") > (
            guest_settings.DAILY_MESSAGE_LIMIT
        ):
            raise GuestQuotaExceeded(
                f"You reached the guest daily limit of {guest_settings.DAILY_MESSAGE_LIMIT} "
                "messages. Please come back tomorrow."
            )
        if await self._counters.increment(f"{_MESSAGES_COUNTER}:all") > (
            guest_settings.GLOBAL_DAILY_MESSAGE_LIMIT
        ):
            raise GuestQuotaExceeded(
                "Guest mode reached its daily limit of messages. Please come back tomorrow."
            )
