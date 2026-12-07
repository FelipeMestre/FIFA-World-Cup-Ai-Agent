from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status

from src.api.v1.auth.dtos.auth_dtos import CurrentUserResponse, LoginRequest, LoginResponse
from src.api.v1.auth.services.dependencies import GuestQuotaServiceDep, JwtDataDep
from src.domain.auth.config import auth_settings, guest_settings
from src.domain.auth.exceptions.auth_exceptions import GuestQuotaExceeded, InvalidCredentials
from src.domain.auth.services.auth_service import AuthService
from src.infra.postgres.interfaces.user_repository_interface import UserRepositoryInterface
from src.infra.postgres.repositories.user_repository import get_user_repository

router = APIRouter(prefix="/auth", tags=["auth"])


def get_auth_service(
    user_repository: Annotated[UserRepositoryInterface, Depends(get_user_repository)],
) -> AuthService:
    return AuthService(user_repository)


AuthServiceDep = Annotated[AuthService, Depends(get_auth_service)]


@router.post(
    "/login",
    response_model=LoginResponse,
    status_code=status.HTTP_200_OK,
    summary="Authenticate with email and password",
    description="Verifies credentials against the stored bcrypt hash and issues a JWT token.",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"description": "Invalid email or password"},
    },
)
async def login(payload: LoginRequest, auth_service: AuthServiceDep) -> LoginResponse:
    try:
        _, token = await auth_service.login(payload.email, payload.password)
    except InvalidCredentials as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        ) from exc
    return LoginResponse(access_token=token, expires_in_minutes=auth_settings.EXP_MINUTES)


@router.post(
    "/guest",
    response_model=LoginResponse,
    status_code=status.HTTP_200_OK,
    summary="Start a guest session",
    description="Creates a throwaway guest account and returns its token, so visitors can use "
    "the app without an account. Guests send a limited number of messages per day.",
    responses={
        status.HTTP_429_TOO_MANY_REQUESTS: {"description": "Daily guest session cap reached"},
    },
)
async def start_guest_session(
    auth_service: AuthServiceDep, quota_service: GuestQuotaServiceDep
) -> LoginResponse:
    try:
        await quota_service.admit_new_session()
    except GuestQuotaExceeded as exc:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=str(exc)) from exc
    _, token = await auth_service.start_guest_session()
    return LoginResponse(
        access_token=token, expires_in_minutes=guest_settings.SESSION_DAYS * 24 * 60
    )


@router.get(
    "/me",
    response_model=CurrentUserResponse,
    status_code=status.HTTP_200_OK,
    summary="Return the authenticated user",
    description=(
        "Loads the user identified by the JWT `sub` claim. "
        "Used by the app shell to show the display name and to tell a guest "
        "session from a registered one."
    ),
    responses={
        status.HTTP_401_UNAUTHORIZED: {"description": "Missing, invalid, or expired token"},
    },
)
async def get_me(
    token_data: JwtDataDep,
    user_repository: Annotated[UserRepositoryInterface, Depends(get_user_repository)],
) -> CurrentUserResponse:
    try:
        user_id = int(token_data["sub"])
    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        ) from exc
    user = await user_repository.get_by_id(user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        )
    return CurrentUserResponse(
        id=user.id,
        email=user.email,
        name=user.name,
        is_admin=user.is_admin,
        # Being a guest is a property of the session, not of the user row:
        # only tokens issued by `start_guest_session` carry the claim.
        is_guest=bool(token_data.get("is_guest", False)),
    )
