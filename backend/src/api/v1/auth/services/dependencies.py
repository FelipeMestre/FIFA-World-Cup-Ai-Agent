"""Reusable auth dependencies other bounded contexts import to require a
logged-in user (`parse_jwt_data`) or an admin (`require_admin`) -- these are
application services per AGENTS.md: reusable pieces of logic, not use-case
orchestration.
"""

from typing import Annotated, Any

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from src.domain.auth.exceptions.auth_exceptions import GuestQuotaExceeded
from src.domain.auth.services.guest_quota_service import GuestQuotaService
from src.domain.auth.services.token_service import decode_access_token
from src.infra.redis.interfaces.daily_counter_repository_interface import (
    DailyCounterRepositoryInterface,
)
from src.infra.redis.repositories.daily_counter_repository import get_daily_counter_repository

_bearer_scheme = HTTPBearer(auto_error=True)


async def parse_jwt_data(
    credentials: Annotated[HTTPAuthorizationCredentials, Depends(_bearer_scheme)],
) -> dict[str, Any]:
    try:
        return decode_access_token(credentials.credentials)
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        ) from exc


JwtDataDep = Annotated[dict[str, Any], Depends(parse_jwt_data)]


async def require_admin(token_data: JwtDataDep) -> dict[str, Any]:
    if not token_data.get("is_admin", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges required",
        )
    return token_data


def get_guest_quota_service(
    counters: Annotated[DailyCounterRepositoryInterface, Depends(get_daily_counter_repository)],
) -> GuestQuotaService:
    return GuestQuotaService(counters)


GuestQuotaServiceDep = Annotated[GuestQuotaService, Depends(get_guest_quota_service)]


async def enforce_guest_message_quota(
    token_data: JwtDataDep, quota_service: GuestQuotaServiceDep
) -> None:
    """Spends one unit of a guest's daily message budget; no-op for other users."""
    if not token_data.get("is_guest", False):
        return
    try:
        await quota_service.admit_message(int(token_data["sub"]))
    except GuestQuotaExceeded as exc:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=str(exc)) from exc
