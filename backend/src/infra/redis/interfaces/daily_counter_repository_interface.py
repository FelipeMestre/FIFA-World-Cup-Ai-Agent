from typing import Protocol


class DailyCounterRepositoryInterface(Protocol):
    async def increment(self, counter_name: str) -> int:
        """Adds one to today's (UTC) count for `counter_name` and returns the new count."""
        ...
